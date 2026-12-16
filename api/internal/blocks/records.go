// Package blocks manages data with a lifetime independent of page revisions.
package blocks

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
)

type Field struct {
	Default  string   `json:"default,omitempty"`
	ID       string   `json:"id"`
	Label    string   `json:"label"`
	Kind     string   `json:"kind"`
	Choices  []string `json:"choices,omitempty"`
	Required bool     `json:"required,omitempty"`
	Private  bool     `json:"private,omitempty"`
	When     string   `json:"when,omitempty"`
	Equals   string   `json:"equals,omitempty"`
}
type Rule struct {
	Trigger    string `json:"trigger"`
	Field      string `json:"field"`
	Equals     string `json:"equals"`
	Status     string `json:"status"`
	AfterHours int    `json:"afterHours"`
}
type Schema struct {
	Participants      []string `json:"participants,omitempty"`
	Reviewers         []string `json:"reviewers,omitempty"`
	Readers           []string `json:"readers,omitempty"`
	Version           int      `json:"version"`
	Kind              string   `json:"kind"`
	Title             string   `json:"title"`
	Fields            []Field  `json:"fields"`
	Anonymous         bool     `json:"anonymous"`
	Repeat            bool     `json:"repeat"`
	ResultsAfterClose bool     `json:"resultsAfterClose,omitempty"`
	Results           bool     `json:"results"`
	Maximum           int      `json:"maximum"`
	Capacity          int      `json:"capacity"`
	Closing           string   `json:"closing"`
	Rules             []Rule   `json:"rules,omitempty"`
}
type Record struct {
	Mine     bool                `json:"mine,omitempty"`
	ID       string              `json:"id"`
	Revision int                 `json:"revision"`
	Version  int                 `json:"version"`
	Owner    string              `json:"owner,omitempty"`
	Created  int64               `json:"created,omitempty"`
	Status   string              `json:"status"`
	Values   map[string][]string `json:"values"`
}
type Change struct {
	RecordID string `json:"recordId"`
	Before   string `json:"before"`
	After    string `json:"after"`
	Revision int    `json:"revision"`
	Actor    string `json:"actor"`
	At       int64  `json:"at"`
}
type State struct {
	Archived    bool
	Schema      Schema
	History     []Schema
	Closed      bool
	Records     []Record
	Eligibility map[string]bool
	Requests    map[string]bool
	Changes     []Change
}
type Target struct {
	ID       string `json:"id"`
	Revision int    `json:"revision"`
	Before   string `json:"before"`
	After    string `json:"after"`
}

func (s *State) manualTargets(now time.Time) []Target {
	targets := []Target{}
	for _, r := range s.Records {
		if after := s.rule(r, "manual", now); after != r.Status {
			targets = append(targets, Target{r.ID, r.Revision, r.Status, after})
		}
	}
	return targets
}

type Command struct {
	History   []Schema            `json:"history,omitempty"`
	Records   []Record            `json:"records"`
	Targets   []Target            `json:"targets,omitempty"`
	Operation string              `json:"operation"`
	RequestID string              `json:"requestId"`
	Schema    Schema              `json:"schema"`
	ID        string              `json:"id"`
	Revision  int                 `json:"revision"`
	Version   int                 `json:"version"`
	Values    map[string][]string `json:"values"`
	Status    string              `json:"status"`
}
type View struct {
	History   []Schema                  `json:"history,omitempty"`
	Reviewer  bool                      `json:"reviewer"`
	Eligible  bool                      `json:"eligible"`
	Archived  bool                      `json:"archived"`
	Schema    Schema                    `json:"schema"`
	Manager   bool                      `json:"manager"`
	Closed    bool                      `json:"closed"`
	Submitted bool                      `json:"submitted"`
	Records   []Record                  `json:"records"`
	Counts    map[string]map[string]int `json:"counts,omitempty"`
	Total     int                       `json:"total"`
	Changes   []Change                  `json:"changes,omitempty"`
	Preview   []Target                  `json:"preview,omitempty"`
}

var ErrDenied = errors.New("operation not allowed")
var ErrConflict = errors.New("data changed, refresh and try again")

func validStatus(v string) bool {
	return slices.Contains([]string{"pending", "approved", "rejected", "review"}, v)
}
func (s Schema) eligible(uid string) bool {
	return len(s.Participants) == 0 || slices.Contains(s.Participants, uid)
}
func (s Schema) validate() error {
	for _, group := range [][]string{s.Participants, s.Reviewers, s.Readers} {
		if len(group) > 1000 {
			return errors.New("too many collection members")
		}
		for _, id := range group {
			if len(id) > 255 || id == "" || strings.TrimSpace(id) != id {
				return errors.New("invalid member ID")
			}
		}
	}
	if s.Kind != "form" && len(s.Reviewers) > 0 {
		return errors.New("reviewers require a form")
	}
	if !slices.Contains([]string{"poll", "form", "survey"}, s.Kind) || strings.TrimSpace(s.Title) == "" || len(s.Title) > 160 || len(s.Fields) < 1 || len(s.Fields) > 64 || s.Maximum < 0 || s.Capacity < 0 {
		return errors.New("invalid block settings")
	}
	if s.Kind == "poll" && (len(s.Fields) != 1 || s.Fields[0].Kind != "multiple" || s.Repeat || !s.Fields[0].Required) {
		return errors.New("poll requires one multiple choice field")
	}
	if s.Closing != "" {
		if _, err := time.Parse(time.RFC3339, s.Closing); err != nil {
			return errors.New("invalid closing time")
		}
	}
	if s.Anonymous && s.Kind == "form" {
		return errors.New("anonymous collection requires a survey or poll")
	}
	ids := map[string]bool{}
	for _, f := range s.Fields {
		if ids[f.ID] || f.ID == "" || len(f.ID) > 100 || len(f.Label) > 256 || strings.TrimSpace(f.Label) == "" || !slices.Contains([]string{"text", "choice", "multiple", "rating", "date", "number", "person", "url", "related"}, f.Kind) {
			return errors.New("invalid field")
		}
		if f.Kind == "related" && (s.Kind != "form" || !s.Repeat || f.Required || f.Default != "") {
			return errors.New("related requests require a repeatable form and an optional field")
		}
		if f.When != "" && !ids[f.When] {
			return errors.New("conditions must reference an earlier question")
		}
		if f.Kind == "choice" || f.Kind == "multiple" {
			if len(f.Choices) < 2 || len(f.Choices) > 100 {
				return errors.New("provide 2 to 100 choices")
			}
			seen := map[string]bool{}
			for _, v := range f.Choices {
				if strings.TrimSpace(v) == "" || len(v) > 256 || seen[v] {
					return errors.New("choices must be distinct")
				}
				seen[v] = true
			}
		}
		if f.Default != "" {
			if s.Kind != "form" || f.Kind == "multiple" {
				return errors.New("defaults require a single form field")
			}
			sample := f
			sample.When = ""
			sample.Default = ""
			if _, err := (Schema{Fields: []Field{sample}}).clean(map[string][]string{f.ID: {f.Default}}); err != nil {
				return errors.New("invalid default answer")
			}
		}
		ids[f.ID] = true
	}
	if len(s.Rules) > 16 || len(s.Rules) > 0 && s.Kind != "form" {
		return errors.New("invalid rules")
	}
	for _, r := range s.Rules {
		if r.Trigger == "elapsed" && r.Status == "pending" || !validStatus(r.Status) || !slices.Contains([]string{"submit", "manual", "elapsed"}, r.Trigger) || r.Field != "" && !ids[r.Field] || r.AfterHours < 0 || r.AfterHours > 87600 {
			return errors.New("invalid workflow rule")
		}
	}
	return nil
}
func (s Schema) clean(input map[string][]string) (map[string][]string, error) {
	out := map[string][]string{}
	for _, f := range s.Fields {
		if f.When != "" && !slices.Contains(out[f.When], f.Equals) {
			continue
		}
		values, present := input[f.ID]
		if !present && f.Default != "" {
			values = []string{f.Default}
		}
		if len(values) == 1 && strings.TrimSpace(values[0]) == "" {
			values = nil
		}
		if len(values) == 0 && f.Required {
			return nil, fmt.Errorf("%s is required", f.Label)
		}
		if f.Kind != "multiple" && len(values) > 1 || s.Kind == "poll" && s.Maximum > 0 && len(values) > s.Maximum {
			return nil, errors.New("too many selections")
		}
		seen := map[string]bool{}
		for _, v := range values {
			valid := true
			switch f.Kind {
			case "choice", "multiple":
				valid = slices.Contains(f.Choices, v)
			case "date":
				_, err := time.Parse("2006-01-02", v)
				valid = err == nil
			case "number":
				n, err := strconv.ParseFloat(v, 64)
				valid = err == nil && !math.IsNaN(n) && !math.IsInf(n, 0)
			case "rating":
				valid = len(v) == 1 && v >= "1" && v <= "5"
			case "url":
				valid = strings.HasPrefix(v, "https://")
			}
			if !valid || seen[v] || len(v) > 8192 {
				return nil, fmt.Errorf("invalid answer for %s", f.Label)
			}
			seen[v] = true
		}
		if len(values) > 0 {
			out[f.ID] = values
		}
	}
	if len(out) == 0 {
		return nil, errors.New("provide at least one answer")
	}
	return out, nil
}
func (s *State) closed(now time.Time) bool {
	end, err := time.Parse(time.RFC3339, s.Schema.Closing)
	return s.Closed || err == nil && !now.Before(end)
}
func (s *State) transition(r *Record, status, actor string, now time.Time) {
	if r.Status == status {
		return
	}
	r.Revision++
	s.Changes = append(s.Changes, Change{r.ID, r.Status, status, r.Revision, actor, now.Unix()})
	r.Status = status
}

// Rules have no network, filesystem or code execution capability. Only the
// first matching transition runs. Replaying it does not repeat its effect.
func (s *State) rule(r Record, event string, now time.Time) string {
	for _, rule := range s.Schema.Rules {
		if event != rule.Trigger || rule.Field != "" && !slices.Contains(r.Values[rule.Field], rule.Equals) {
			continue
		}
		if event == "elapsed" && (r.Status != "pending" || now.Unix()-r.Created < int64(rule.AfterHours)*3600) {
			continue
		}
		return rule.Status
	}
	return r.Status
}
func (s *State) Tick(now time.Time) bool {
	before := len(s.Changes)
	for i, r := range s.Records {
		s.transition(&s.Records[i], s.rule(r, "elapsed", now), "schedule", now)
	}
	return before != len(s.Changes)
}

// Archive question definitions without importing permissions or executable actions.
func archiveSchema(s Schema) Schema {
	s.Rules = nil
	s.Readers = nil
	s.Reviewers = nil
	s.Participants = nil
	s.Results = false
	return s
}

// A link identifies another response by this submitter in this collection.
// Never look up foreign records or dereference the link for reviewers.
func validLinks(schema Schema, values map[string][]string, id, owner string, owners map[string]string) bool {
	for _, f := range schema.Fields {
		if f.Kind != "related" {
			continue
		}
		for _, target := range values[f.ID] {
			if owner == "" || target == id || owners[target] != owner {
				return false
			}
		}
	}
	return true
}

func (s *State) Apply(cmd Command, uid string, manager bool, now time.Time) (View, error) {
	if uid == "" {
		return View{}, ErrDenied
	}
	if cmd.Operation == "" {
		return s.view(uid, manager, now), nil
	}
	if s.Archived {
		return View{}, ErrDenied
	}
	review := cmd.Operation == "review" && slices.Contains(s.Schema.Reviewers, uid)
	if !manager && !review && cmd.Operation != "submit" && cmd.Operation != "remove" {
		return View{}, ErrDenied
	}
	if s.Schema.Version != cmd.Version {
		return View{}, ErrConflict
	}
	if cmd.Operation == "preview" {
		v := s.view(uid, manager, now)
		v.Preview = s.manualTargets(now)
		return v, nil
	}
	if _, err := uuid.Parse(cmd.RequestID); err != nil {
		return View{}, errors.New("request ID required")
	}
	key := fmt.Sprintf("%x", sha256.Sum256([]byte(uid+"\x00"+cmd.RequestID)))
	if s.Requests[key] {
		return s.view(uid, manager, now), nil
	}
	if s.Schema.Version == 0 && cmd.Operation != "configure" && cmd.Operation != "archive" {
		return View{}, ErrDenied
	}
	switch cmd.Operation {
	case "archive":
		if s.Schema.Version != 0 || len(cmd.Records) == 0 {
			return View{}, ErrConflict
		}
		schema := archiveSchema(cmd.Schema)
		if schema.Version == 0 {
			schema.Version = 1
		}
		if schema.Version < 1 {
			return View{}, ErrConflict
		}
		if err := schema.validate(); err != nil {
			return View{}, err
		}
		versions := map[int]Schema{schema.Version: schema}
		var history []Schema
		for _, v := range cmd.History {
			v = archiveSchema(v)
			if v.Version < 1 || v.Version >= schema.Version || v.Anonymous != schema.Anonymous || v.Kind != schema.Kind || v.validate() != nil {
				return View{}, errors.New("invalid question history")
			}
			if _, exists := versions[v.Version]; exists {
				return View{}, errors.New("duplicate question version")
			}
			versions[v.Version] = v
			history = append(history, v)
		}
		owners := map[string]string{}
		for _, r := range cmd.Records {
			owners[r.ID] = r.Owner
		}
		ids := map[string]bool{}
		var records []Record
		for i, r := range cmd.Records {
			if ids[r.ID] || r.ID == "" || len(r.ID) > 128 || !validStatus(r.Status) {
				return View{}, fmt.Errorf("invalid or duplicate record at row %d", i+1)
			}
			ids[r.ID] = true
			if r.Version == 0 {
				r.Version = schema.Version
			}
			definition, ok := versions[r.Version]
			if !ok || r.Revision < 0 || !validLinks(definition, r.Values, r.ID, r.Owner, owners) {
				return View{}, fmt.Errorf("invalid version or link at row %d", i+1)
			}
			clean, err := definition.clean(r.Values)
			if err != nil || len(clean) != len(r.Values) {
				return View{}, fmt.Errorf("unmapped or invalid answer at row %d", i+1)
			}
			if schema.Anonymous {
				r.Created = 0
				r.Owner = ""
				r.ID = uuid.NewString()
			}
			r.Values = clean
			r.Mine = false
			if r.Revision == 0 {
				r.Revision = 1
			}
			records = append(records, r)
		}
		s.History = history
		s.Archived = true
		s.Closed = true
		s.Records = records
		s.Schema = schema
	case "configure":
		next := cmd.Schema
		if err := next.validate(); err != nil {
			return View{}, err
		}
		if s.Schema.Version > 0 {
			if s.Schema.Anonymous != next.Anonymous || s.Schema.Kind != next.Kind {
				return View{}, errors.New("privacy and type cannot change")
			}
			if len(s.Records) > 0 {
				if len(next.Fields) < len(s.Schema.Fields) || s.Schema.Repeat != next.Repeat {
					return View{}, ErrConflict
				}
				for i, f := range s.Schema.Fields {
					nf := next.Fields[i]
					if f.ID != nf.ID || f.Kind != nf.Kind || !slices.Equal(f.Choices, nf.Choices) || f.Private && !nf.Private {
						return View{}, errors.New("preserve existing fields after submissions")
					}
				}
			}
			s.History = append(s.History, s.Schema)
		}
		next.Version = cmd.Version + 1
		s.Schema = next
	case "close", "open":
		s.Closed = cmd.Operation == "close"
	case "submit":
		if !s.Schema.eligible(uid) {
			return View{}, ErrDenied
		}
		if s.closed(now) {
			return View{}, errors.New("collection closed")
		}
		values, err := s.Schema.clean(cmd.Values)
		if err != nil {
			return View{}, err
		}
		if slices.ContainsFunc(s.Schema.Fields, func(f Field) bool { return f.Kind == "related" }) {
			owners := map[string]string{}
			for _, r := range s.Records {
				owners[r.ID] = r.Owner
			}
			if !validLinks(s.Schema, values, cmd.ID, uid, owners) {
				return View{}, ErrDenied
			}
		}
		index := -1
		for i, r := range s.Records {
			if cmd.ID != "" && r.ID == cmd.ID {
				if r.Owner != uid {
					return View{}, ErrDenied
				}
				index = i
			}
		}
		if cmd.ID != "" && index < 0 {
			return View{}, ErrDenied
		}
		if index >= 0 && s.Records[index].Revision != cmd.Revision {
			return View{}, ErrConflict
		}
		if index == -1 && !s.Schema.Repeat && s.Eligibility[uid] {
			return View{}, errors.New("already submitted")
		}
		if s.Schema.Kind == "poll" && s.Schema.Capacity > 0 {
			f := s.Schema.Fields[0].ID
			for _, option := range values[f] {
				count := 0
				for i, r := range s.Records {
					if i != index && slices.Contains(r.Values[f], option) {
						count++
					}
				}
				if count >= s.Schema.Capacity {
					return View{}, errors.New("option is full")
				}
			}
		}
		rec := Record{ID: uuid.NewString(), Revision: 1, Owner: uid, Created: now.Unix(), Values: values, Version: s.Schema.Version, Status: "pending"}
		if index >= 0 {
			previous := s.Records[index]
			rec.ID = previous.ID
			rec.Created = previous.Created
			rec.Revision = previous.Revision + 1
		}
		if s.Schema.Anonymous {
			rec.Owner = ""
			rec.Created = 0
		}
		if s.Eligibility == nil {
			s.Eligibility = map[string]bool{}
		}
		if !s.Schema.Repeat {
			s.Eligibility[uid] = true
		}
		s.transition(&rec, s.rule(rec, "submit", now), "submission", now)
		if index < 0 {
			s.Records = append(s.Records, rec)
		} else {
			s.Records[index] = rec
		}
	case "review", "remove", "undo":
		if s.Schema.Kind != "form" {
			return View{}, ErrDenied
		}
		i := slices.IndexFunc(s.Records, func(r Record) bool { return r.ID == cmd.ID })
		if i < 0 || !manager && !review && s.Records[i].Owner != uid {
			return View{}, ErrDenied
		}
		if s.Records[i].Revision != cmd.Revision {
			return View{}, ErrConflict
		}
		if cmd.Operation == "remove" {
			if !manager && s.closed(now) {
				return View{}, ErrDenied
			}
			for _, f := range s.Schema.Fields {
				if f.Kind == "related" && slices.ContainsFunc(s.Records, func(r Record) bool { return slices.Contains(r.Values[f.ID], cmd.ID) }) {
					return View{}, errors.New("remove links to this request first")
				}
			}
			delete(s.Eligibility, s.Records[i].Owner)
			s.Records = slices.Delete(s.Records, i, i+1)
		} else {
			status := cmd.Status
			if cmd.Operation == "undo" {
				status = ""
				for _, change := range s.Changes {
					if change.RecordID == cmd.ID && change.Revision == cmd.Revision {
						status = change.Before
					}
				}
			}
			if !validStatus(status) {
				return View{}, ErrConflict
			}
			s.transition(&s.Records[i], status, uid, now)
		}
	case "run":
		if cmd.Targets == nil || !slices.Equal(s.manualTargets(now), cmd.Targets) {
			return View{}, ErrConflict
		}
		if s.Schema.Kind != "form" {
			return View{}, ErrDenied
		}
		for i, r := range s.Records {
			s.transition(&s.Records[i], s.rule(r, "manual", now), uid, now)
		}
	default:
		return View{}, errors.New("unknown action")
	}
	if s.Requests == nil {
		s.Requests = map[string]bool{}
	}
	s.Requests[key] = true
	return s.view(uid, manager, now), nil
}
func (s *State) view(uid string, manager bool, now time.Time) View {
	v := View{Archived: s.Archived, Manager: manager, Schema: s.Schema, Closed: s.closed(now), Submitted: s.Eligibility[uid], Records: []Record{}}
	v.Eligible = s.Schema.eligible(uid)
	v.Reviewer = !s.Archived && s.Schema.Kind == "form" && slices.Contains(s.Schema.Reviewers, uid)
	if manager {
		v.Changes = s.Changes
		for _, past := range s.History {
			v.History = append(v.History, archiveSchema(past))
		}
	} else {
		v.Schema.Rules = nil
		v.Schema.Readers = nil
		v.Schema.Reviewers = nil
		v.Schema.Participants = nil
	}
	if manager || !s.Archived && (!s.Schema.ResultsAfterClose || v.Closed) && (s.Schema.Results || slices.Contains(s.Schema.Readers, uid)) {
		v.Total = len(s.Records)
		v.Counts = map[string]map[string]int{}
	}
	for _, r := range s.Records {
		if manager || !s.Archived && r.Owner == uid {
			r.Mine = r.Owner == uid
			v.Records = append(v.Records, r)
		} else if v.Reviewer {
			projected := r
			projected.Values = map[string][]string{}
			for _, f := range s.Schema.Fields {
				if !f.Private && len(r.Values[f.ID]) > 0 {
					projected.Values[f.ID] = r.Values[f.ID]
				}
			}
			v.Records = append(v.Records, projected)
		}
		if v.Counts == nil {
			continue
		}
		for _, f := range s.Schema.Fields {
			if f.Private || !slices.Contains([]string{"multiple", "choice", "rating"}, f.Kind) {
				continue
			}
			if v.Counts[f.ID] == nil {
				v.Counts[f.ID] = map[string]int{}
			}
			for _, choice := range r.Values[f.ID] {
				v.Counts[f.ID][choice]++
			}
		}
	}
	return v
}
