package blocks

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
)

func poll() Schema {
	return Schema{Kind: "poll", Title: "Lunch", Maximum: 1, Capacity: 1, Results: true, Fields: []Field{{ID: "choice", Kind: "multiple", Label: "Lunch", Choices: []string{"soup", "wrap"}, Required: true}}}
}
func request(op string) Command {
	return Command{Operation: op, RequestID: uuid.NewString(), Version: 1}
}
func setup(schema Schema) Command {
	return Command{Operation: "configure", RequestID: uuid.NewString(), Schema: schema}
}
func TestConcurrentCapacityAndIsolation(t *testing.T) {
	store := NewStore(nil)
	ctx := context.Background()
	k := Scope{"d", "b", "t", "p"}
	if _, err := store.Execute(ctx, k, "editor", true, setup(poll())); err != nil {
		t.Fatal(err)
	}
	var wins atomic.Int32
	var wg sync.WaitGroup
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			cmd := request("submit")
			cmd.Values = map[string][]string{"choice": {"wrap"}}
			if _, err := store.Execute(ctx, k, uuid.NewString(), false, cmd); err == nil {
				wins.Add(1)
			}
		}()
	}
	wg.Wait()
	if wins.Load() != 1 {
		t.Fatal(wins.Load())
	}
	read, err := store.Execute(ctx, k, "reader", false, Command{})
	if err != nil || read.Counts["choice"]["wrap"] != 1 || len(read.Records) != 0 {
		t.Fatal(read, err)
	}
	k.Project = "other"
	read, err = store.Execute(ctx, k, "editor", true, Command{})
	if err != nil || read.Total != 0 || read.Schema.Version != 0 {
		t.Fatal("cross-space result")
	}
}
func TestBallotRules(t *testing.T) {
	var state State
	now := time.Now()
	s := poll()
	s.Anonymous = true
	if _, err := state.Apply(setup(s), "u", false, now); err != ErrDenied {
		t.Fatal(err)
	}
	if _, err := state.Apply(setup(s), "m", true, now); err != nil {
		t.Fatal(err)
	}
	for _, bad := range [][]string{nil, {"x"}, {"wrap", "soup"}} {
		cmd := request("submit")
		cmd.Values = map[string][]string{"choice": bad}
		if _, err := state.Apply(cmd, "u", false, now); err == nil {
			t.Fatal("bad vote")
		}
	}
	cmd := request("submit")
	cmd.Values = map[string][]string{"choice": {"soup"}}
	for range 2 {
		v, err := state.Apply(cmd, "u", false, now)
		if err != nil || !v.Submitted || v.Total != 1 || len(v.Records) > 0 {
			t.Fatal(err, v)
		}
	}
	cmd.RequestID = uuid.NewString()
	if _, err := state.Apply(cmd, "u", false, now); err == nil {
		t.Fatal("repeat")
	}
	v, err := state.Apply(request("close"), "m", true, now)
	if err != nil || !v.Closed || v.Records[0].Owner != "" || v.Records[0].Created != 0 {
		t.Fatal(v, err)
	}
	if _, err := state.Apply(cmd, "visitor", false, now); err == nil {
		t.Fatal("closed")
	}
	edit := setup(poll())
	edit.Version = 1
	if _, err := state.Apply(edit, "m", true, now); err == nil {
		t.Fatal("privacy changed")
	}
}
func TestFormLifecycle(t *testing.T) {
	var state State
	now := time.Now()
	schema := Schema{Title: "Access", Kind: "form", Repeat: true, Fields: []Field{
		{ID: "level", Label: "Level", Kind: "choice", Choices: []string{"basic", "advanced"}, Required: true},
		{ID: "days", Label: "Days", Kind: "number", When: "level", Equals: "advanced", Required: true},
		{ID: "start", Label: "Start", Kind: "date"}, {ID: "feedback", Label: "Rating", Kind: "rating", Private: true},
	}, Rules: []Rule{{Trigger: "elapsed", AfterHours: 1, Status: "review"}, {Trigger: "manual", Status: "approved"}}}
	if _, err := state.Apply(setup(schema), "m", true, now); err != nil {
		t.Fatal(err)
	}
	cmd := request("submit")
	cmd.Values = map[string][]string{"level": {"advanced"}}
	if _, err := state.Apply(cmd, "u", false, now); err == nil {
		t.Fatal("conditional requirement")
	}
	cmd.Values["level"] = []string{"basic"}
	cmd.Values["days"] = []string{"5"}
	cmd.Values["feedback"] = []string{"3"}
	cmd.Values["start"] = []string{"2026-12-16"}
	view, err := state.Apply(cmd, "u", false, now)
	if err != nil || len(view.Records) != 1 || view.Records[0].Values["days"] != nil || !view.Records[0].Mine {
		t.Fatal(view, err)
	}
	rec := view.Records[0]
	cmd.RequestID = uuid.NewString()
	cmd.ID = rec.ID
	cmd.Revision = 1
	if _, err := state.Apply(cmd, "other", false, now); err != ErrDenied {
		t.Fatal("owner check")
	}
	if _, err := state.Apply(cmd, "u", false, now); err != nil {
		t.Fatal(err)
	}
	cmd.RequestID = uuid.NewString()
	if _, err := state.Apply(cmd, "u", false, now); err != ErrConflict {
		t.Fatal("stale update")
	}
	if state.Tick(now) || !state.Tick(now.Add(time.Hour)) {
		t.Fatal("deadline")
	}
	before, err := state.Apply(request("preview"), "m", true, now)
	if err != nil || len(before.Preview) != 1 || before.Records[0].Status != "review" {
		t.Fatal(before, err)
	}
	run := request("run")
	run.Targets = before.Preview
	run.Targets[0].Revision--
	if _, err := state.Apply(run, "m", true, now); err != ErrConflict {
		t.Fatal("stale preview accepted", err)
	}
	run.Targets[0].Revision++
	after, err := state.Apply(run, "m", true, now)
	if err != nil || after.Records[0].Status != "approved" {
		t.Fatal(err)
	}
	undo := request("undo")
	undo.ID = rec.ID
	undo.Revision = after.Records[0].Revision
	v, err := state.Apply(undo, "m", true, now)
	if err != nil || v.Records[0].Status != "review" {
		t.Fatal(v, err)
	}
	remove := request("remove")
	remove.ID = rec.ID
	remove.Revision = v.Records[0].Revision
	if _, err := state.Apply(remove, "other", false, now); err != ErrDenied {
		t.Fatal("removed another user's record")
	}
	if v, err = state.Apply(remove, "u", false, now); err != nil || len(v.Records) > 0 {
		t.Fatal(v, err)
	}
}
func TestAssetProjection(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/rest/assets/1.0/objectconnectedtickets/42/tickets" && r.Method == "GET" && r.Header.Get("Authorization") == "Bearer fixture" {
			w.Write([]byte(`{"tickets":[{"key":"JOB-10","title":"Check","link":"https://ignored.invalid/"}]}`))
			return
		}
		if r.URL.Path != "/rest/assets/1.0/object/navlist/aql" || r.Header.Get("Authorization") != "Bearer fixture" {
			t.Error("bad request")
		}
		var in map[string]any
		json.NewDecoder(r.Body).Decode(&in)
		if in["qlQuery"] != `Key IN ("LAB-1")` {
			t.Error(in)
		}
		w.Write([]byte(`{"objectEntries":[{"id":42,"objectKey":"LAB-1","label":"one","objectType":{"objectSchemaId":7,"name":"Service"},"attributes":[{"objectTypeAttributeId":1,"objectAttributeValues":[{"displayValue":"Allowed"},{"referencedObject":{"objectKey":"LAB-4"},"displayValue":"Private"}]},{"objectTypeAttributeId":2,"objectAttributeValues":[{"displayValue":"Private"}]}]}]}`))
	}))
	defer server.Close()
	v := AssetView{Tickets: true, Server: server.URL, Token: "fixture", Schema: 7, Keys: []string{"LAB-1"}, Attributes: map[string]string{"1": "Permitted"}}
	result, err := v.Read(context.Background(), server.Client(), 1)
	data, _ := json.Marshal(result)
	if err != nil || len(result) != 1 || !strings.Contains(string(data), "Allowed") || strings.Contains(string(data), "Private") {
		t.Fatal(result, err)
	}
	tickets, err := v.Related(context.Background(), server.Client(), result[0])
	if err != nil || len(tickets) != 1 || tickets[0].Link != server.URL+"/browse/JOB-10" {
		t.Fatal(tickets, err)
	}
	v.Tickets = false
	if _, err = v.Related(context.Background(), server.Client(), result[0]); err != ErrDenied {
		t.Fatal(err)
	}
	v.Schema = 8
	if _, err = v.Read(context.Background(), server.Client(), 1); err == nil {
		t.Fatal("returned outside schema")
	}
}

func TestHistoricalCollectionIsInert(t *testing.T) {
	var state State
	cmd := setup(poll())
	cmd.Operation = "archive"
	cmd.Records = []Record{{ID: "row", Status: "approved", Owner: "user", Values: map[string][]string{"choice": {"soup"}}}}
	now := time.Now()
	if _, err := state.Apply(cmd, "reader", false, now); err != ErrDenied {
		t.Fatal("reader imported records")
	}
	view, err := state.Apply(cmd, "m", true, now)
	if err != nil || !view.Archived || !view.Closed || len(view.Records) != 1 || view.Schema.Results {
		t.Fatal(view, err)
	}
	reader, _ := state.Apply(Command{}, "user", false, now)
	if len(reader.Records) > 0 || reader.Total != 0 {
		t.Fatal("private archive exposed")
	}
	if _, err = state.Apply(request("open"), "m", true, now); err != ErrDenied {
		t.Fatal("archive reopened")
	}
}

func TestCollectionRoles(t *testing.T) {
	s := poll()
	s.Kind = "form"
	s.Results = false
	s.Participants = []string{"user"}
	s.Readers = []string{"auditor"}
	s.Reviewers = []string{"lead"}
	s.Fields = append(s.Fields, Field{ID: "note", Label: "Internal", Kind: "text", Private: true})
	var state State
	now := time.Now()
	if _, err := state.Apply(setup(s), "admin", true, now); err != nil {
		t.Fatal(err)
	}
	cmd := request("submit")
	cmd.Values = map[string][]string{"choice": {"wrap"}, "note": {"sensitive"}}
	if _, err := state.Apply(cmd, "auditor", false, now); err != ErrDenied {
		t.Fatal(err)
	}
	own, err := state.Apply(cmd, "user", false, now)
	if err != nil || !own.Eligible || len(own.Records) != 1 {
		t.Fatal(err)
	}
	totals := state.view("auditor", false, now)
	if totals.Total != 1 || len(totals.Records) > 0 || totals.Schema.Participants != nil {
		t.Fatal(totals)
	}
	lead := state.view("lead", false, now)
	if !lead.Reviewer || len(lead.Records) != 1 || lead.Records[0].Values["note"] != nil || lead.Total != 0 {
		t.Fatal(lead)
	}
	decision := request("review")
	decision.Status = "approved"
	decision.ID = lead.Records[0].ID
	decision.Revision = 1
	if _, err = state.Apply(decision, "auditor", false, now); err != ErrDenied {
		t.Fatal(err)
	}
	if _, err = state.Apply(decision, "lead", false, now); err != nil {
		t.Fatal(err)
	}
	if state.view("user", false, now).Records[0].Values["note"][0] != "sensitive" {
		t.Fatal("projection modified owner's record")
	}
	decision = request("remove")
	decision.ID = lead.Records[0].ID
	decision.Revision = 2
	if _, err = state.Apply(decision, "lead", false, now); err != ErrDenied {
		t.Fatal(err)
	}
}

func TestFixtureArchiveAndDefaults(t *testing.T) {
	raw, err := os.ReadFile("../../../examples/confluence-pilot/historical-poll.json")
	if err != nil {
		t.Fatal(err)
	}
	cmd := request("archive")
	cmd.Version = 0
	if err = json.Unmarshal(raw, &cmd); err != nil {
		t.Fatal(err)
	}
	var state State
	v, err := state.Apply(cmd, "manager", true, time.Now())
	if err != nil || v.Total != 3 || v.Counts["room"]["East"] != 2 || !v.Archived {
		t.Fatal(v, err)
	}
	schema := Schema{Kind: "form", Title: "Date", Fields: []Field{{Kind: "date", ID: "when", Label: "Day", Default: "2026-12-12", Required: true}}}
	if err = schema.validate(); err != nil {
		t.Fatal(err)
	}
	values, err := schema.clean(nil)
	if err != nil || values["when"][0] != "2026-12-12" {
		t.Fatal(values, err)
	}
	schema.Fields[0].Default = "invalid"
	if schema.validate() == nil {
		t.Fatal("bad default")
	}
}

func TestTotalsEmbargo(t *testing.T) {
	now := time.Now()
	s := State{Schema: Schema{Kind: "poll", Results: true, ResultsAfterClose: true, Readers: []string{"reader"}, Closing: now.Add(time.Hour).Format(time.RFC3339), Fields: []Field{{ID: "q", Kind: "choice"}}}, Records: []Record{{ID: "r", Values: map[string][]string{"q": {"yes"}}}}}
	for _, user := range []string{"reader", "public"} {
		if v := s.view(user, false, now); v.Total != 0 || v.Counts != nil {
			t.Fatal(v)
		}
		if v := s.view(user, false, now.Add(time.Hour)); v.Counts["q"]["yes"] != 1 {
			t.Fatal(v)
		}
	}
	if s.view("manager", true, now).Total != 1 {
		t.Fatal("manager lost visibility")
	}
	s.Archived = true
	if s.view("reader", false, now.Add(time.Hour)).Total != 0 {
		t.Fatal("archived totals disclosed")
	}
}

func TestAssetWindow(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Page int }
		json.NewDecoder(r.Body).Decode(&in)
		var rows []map[string]any
		for i := 1; i <= 25; i++ {
			number := 25*(in.Page-1) + i
			key := fmt.Sprintf("LAB-%d", number)
			row := map[string]any{"objectKey": key, "objectType": map[string]int{"objectSchemaId": 7}}
			if number == 1 {
				row["attributes"] = json.RawMessage(`[{"objectTypeAttributeId":1,"objectAttributeValues":[{"referencedObject":{"objectKey":"LAB-26"}},{"referencedObject":{"objectKey":"LAB-76"}}]}]`)
			}
			rows = append(rows, row)
		}
		json.NewEncoder(w).Encode(map[string]any{"objectEntries": rows})
	}))
	defer server.Close()
	v := AssetView{Server: server.URL, Token: "fixture", Schema: 7, Query: "approved", Attributes: map[string]string{"1": "Visible"}}
	rows, err := v.ReadPages(context.Background(), server.Client(), 1, 3)
	if err != nil || len(rows) != 75 || len(rows[0].Links) != 1 || rows[0].Links[0] != "LAB-26" {
		t.Fatal("invalid projection", err)
	}
	if _, err = v.ReadPages(context.Background(), server.Client(), 1, 4); err != ErrDenied {
		t.Fatal("window exceeded")
	}
}

func TestRelatedRequests(t *testing.T) {
	now := time.Now()
	form := Schema{Kind: "form", Repeat: true, Title: "Follow up", Fields: []Field{{ID: "title", Kind: "text", Label: "Request"}, {ID: "ref", Kind: "related", Label: "Previous"}}}
	var s State
	if _, err := s.Apply(setup(form), "manager", true, now); err != nil {
		t.Fatal(err)
	}
	cmd := request("submit")
	cmd.Values = map[string][]string{"title": {"one"}}
	first, err := s.Apply(cmd, "person", false, now)
	if err != nil {
		t.Fatal(err)
	}
	id := first.Records[0].ID
	cmd.RequestID = uuid.NewString()
	cmd.Values["ref"] = []string{id}
	if _, err := s.Apply(cmd, "other", false, now); err != ErrDenied {
		t.Fatal("foreign request linked")
	}
	if _, err := s.Apply(cmd, "person", false, now); err != nil {
		t.Fatal(err)
	}
	rm := request("remove")
	rm.ID = id
	rm.Revision = 1
	if _, err := s.Apply(rm, "person", false, now); err == nil {
		t.Fatal("removed linked request")
	}
}
func TestQuestionHistoryArchive(t *testing.T) {
	old := poll()
	old.Version = 1
	old.Participants = []string{"private"}
	current := poll()
	current.Version = 2
	current.Title = "Lunch today"
	cmd := setup(current)
	cmd.Operation = "archive"
	cmd.Records = []Record{{ID: "a", Version: 1, Revision: 3, Status: "approved", Values: map[string][]string{"choice": {"soup"}}}}
	var s State
	now := time.Now()
	if _, err := s.Apply(cmd, "m", true, now); err == nil {
		t.Fatal("missing historical schema")
	}
	cmd.History = []Schema{old}
	v, err := s.Apply(cmd, "m", true, now)
	if err != nil || len(v.History) != 1 || v.History[0].Participants != nil || v.Records[0].Version != 1 || v.Records[0].Revision != 3 || v.Total != 1 {
		t.Fatal(v, err)
	}
	if s.view("reader", false, now).History != nil {
		t.Fatal("private history")
	}
}

func TestWorkshopCollectionSettings(t *testing.T) {
	data, err := os.ReadFile("../../../frontend/src/components/workspace/workshop.json")
	if err != nil {
		t.Fatal(err)
	}
	var examples map[string]Schema
	if err = json.Unmarshal(data, &examples); err != nil {
		t.Fatal(err)
	}
	for _, kind := range []string{"poll", "survey", "form"} {
		var state State
		config := examples[kind]
		config.Kind = kind
		now := time.Now()
		if _, err := state.Apply(setup(config), "editor", true, now); err != nil {
			t.Fatal(kind, err)
		}
		if kind != "form" {
			continue
		}
		var firstID string
		for _, room := range []string{"Studio", "Library"} {
			cmd := request("submit")
			cmd.Values = map[string][]string{"room": {room}, "day": {"2027-01-12"}}
			if firstID != "" {
				cmd.Values["earlier"] = []string{firstID}
			}
			result, err := state.Apply(cmd, "author", false, now)
			if err != nil {
				t.Fatal(err)
			}
			firstID = result.Records[0].ID
		}
		preview, err := state.Apply(request("preview"), "editor", true, now)
		if err != nil || len(preview.Preview) != 1 || preview.Preview[0].ID != firstID || preview.Preview[0].After != "review" {
			t.Fatal("incorrect workshop preview", err)
		}
	}
}
