package document

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/google/uuid"
	"kollab/api/internal/domain"
	"regexp"
	"strings"
	"time"
)

type Passage struct {
	ID        int    `json:"id"`
	Text      string `json:"text"`
	Heading   string `json:"heading,omitempty"`
	CanInsert bool   `json:"canInsert,omitempty"`
	Section   bool   `json:"section,omitempty"`
	block     int
	end       int
}
type Edit struct {
	ID     int    `json:"id"`
	Before string `json:"before"`
	After  string `json:"after"`
	Kind   string `json:"kind,omitempty"`
	// Populated only after resolving a user-bound pair of checkpoints.
	restore string
}
type tree map[string]any

// Traverse only supported text containers. Unknown block contents and node
// attributes are opaque. A mark can also be an inline comment or a link.
func visit(content string, fn func(Passage, tree) error) (tree, error) {
	var root tree
	d := json.NewDecoder(strings.NewReader(content))
	d.UseNumber()
	if !json.Valid([]byte(content)) || d.Decode(&root) != nil || root["type"] != "doc" {
		return nil, errors.New("invalid page")
	}
	n := 0
	heading := ""
	block := 0
	var walk func(tree, int, bool) error
	walk = func(node tree, depth int, inHeading bool) error {
		if depth > 100 {
			return errors.New("page nesting exceeds limit")
		}
		switch node["type"] {
		case "doc", "paragraph", "bulletList", "orderedList", "listItem", "blockquote", "table", "tableRow", "tableHeader", "tableCell":
		case "heading":
			inHeading = true
		case "text":
			marks, _ := node["marks"].([]any)
			for _, raw := range marks {
				mark, _ := raw.(map[string]any)
				switch mark["type"] {
				case "bold", "italic", "strike", "underline", "highlight", "textStyle", "subscript", "superscript":
				default:
					return nil
				}
			}
			t, _ := node["text"].(string)
			if strings.TrimSpace(t) == "" || strings.Contains(t, "://") {
				return nil
			}
			if inHeading {
				heading = t
			}
			n++
			return fn(Passage{ID: n, Text: t, Heading: heading, block: block, end: block}, node)
		default:
			return nil
		}
		children, _ := node["content"].([]any)
		for i, c := range children {
			if depth == 0 {
				block = i
			}
			obj, _ := c.(map[string]any)
			if err := walk(obj, depth+1, inHeading); err != nil {
				return err
			}
		}
		return nil
	}
	return root, walk(root, 0, false)
}

func Passages(content string) ([]Passage, error) {
	result := []Passage{}
	_, err := visit(content, func(p Passage, _ tree) error { result = append(result, p); return nil })
	return result, err
}

func Exact(pages []Passage, find, replace string, word, pattern, fold bool) ([]Edit, error) {
	if len(find) > 500 || len(replace) > 2000 || find == "" {
		return nil, errors.New("invalid search or replacement")
	}
	if !pattern {
		find = regexp.QuoteMeta(find)
	}
	if word {
		find = `\b(?:` + find + `)\b`
	}
	if fold {
		find = "(?i)" + find
	}
	re, err := regexp.Compile(find)
	if err != nil || re.MatchString("") {
		return nil, errors.New("use a nonempty search pattern")
	}
	edits := []Edit{}
	for _, p := range pages {
		// Limit expansion before allocating replacement text.
		if len(p.Text) > 64000 || !re.MatchString(p.Text) {
			continue
		}
		matches := re.FindAllStringIndex(p.Text, 1001)
		if len(matches) > 1000 || len(matches)*len(replace) > 64000 {
			return nil, errors.New("too many replacements in one passage")
		}
		for _, m := range matches {
			if m[0] == m[1] {
				return nil, errors.New("zero length match")
			}
		}
		next := re.ReplaceAllLiteralString(p.Text, replace)
		if strings.TrimSpace(next) != "" && next != p.Text {
			edits = append(edits, Edit{ID: p.ID, Before: p.Text, After: next})
		}
	}
	return edits, nil
}

func Revision(doc *domain.Document) string {
	raw, _ := json.Marshal([]any{doc.ID, doc.TeamID, doc.ProjectID, doc.ParentID, doc.Title, doc.Slug, doc.Content, doc.UpdatedAt.UTC()})
	return fmt.Sprintf("%x", sha256.Sum256(raw))
}

var ErrChanged = errors.New("page changed or open in another session")

type MaintenanceWrite struct {
	Set           string `json:"set"`
	DocumentID    string `json:"documentId"`
	Base          string `json:"base"`
	Edits         []Edit `json:"edits"`
	Reference     string `json:"reference,omitempty"`
	ReferenceBase string `json:"referenceBase,omitempty"`
}

func (w MaintenanceWrite) Receipt(user string) string {
	data, _ := json.Marshal([]string{user, w.Set, w.DocumentID})
	return uuid.NewSHA1(uuid.NameSpaceOID, data).String()
}
func (w MaintenanceWrite) BeforeID(user string) string {
	return uuid.NewSHA1(uuid.NameSpaceOID, []byte(w.Receipt(user)+"/before")).String()
}

func (s *DocumentService) ApplyMaintenance(ctx context.Context, user string, w MaintenanceWrite) error {
	if _, err := uuid.Parse(w.Set); err != nil || w.DocumentID == "" || w.Base == "" {
		return ErrChanged
	}
	var saved *domain.Document
	err := s.repo.WithDocumentWrite(ctx, w.DocumentID, s.taskRepo, func(r domain.DocumentRepository, tasks domain.TaskRepository) error {
		d, e := r.GetByID(ctx, w.DocumentID)
		if e != nil || d.DeletedAt != nil {
			return ErrChanged
		}
		before, receipt := w.BeforeID(user), w.Receipt(user)
		if existing, _ := r.GetVersionByID(ctx, receipt); existing != nil {
			prior, err := r.GetVersionByID(ctx, before)
			if err != nil || prior.DocumentID != d.ID || existing.DocumentID != d.ID {
				return ErrChanged
			}
			applied, err := Patch(prior.Content, w.Edits)
			if err != nil || applied != existing.Content {
				return ErrChanged
			}
			return nil
		}
		if Revision(d) != w.Base {
			return ErrChanged
		}
		if x, ok := r.(interface {
			PrepareMaintenance(context.Context, string, string) error
		}); ok {
			if e = x.PrepareMaintenance(ctx, d.ID, d.Content); e != nil {
				return ErrChanged
			}
		}
		body, e := Patch(d.Content, w.Edits)
		if e != nil || body == d.Content {
			return ErrChanged
		}
		latest, e := r.GetLatestVersion(ctx, d.ID)
		if e != nil {
			return e
		}
		number := 1
		if latest != nil {
			number = latest.VersionNumber + 1
		}
		now := time.Now()
		for i, id := range []string{before, receipt} {
			msg := []string{"Before change set ", "Applied change set "}[i] + w.Set
			if i == 1 {
				d.Content = body
			}
			if e = r.SaveVersion(ctx, &domain.DocumentVersion{ID: id, DocumentID: d.ID, Content: d.Content, VersionNumber: number + i, CreatedAt: now, CreatedBy: &user, ChangeSummary: &msg}); e != nil {
				return e
			}
		}
		d.UpdatedAt = now
		d.UpdatedByID = user
		if e = r.Update(ctx, d); e != nil {
			return e
		}
		saved = d
		return indexFields(ctx, r, tasks, d)
	})
	if err == nil && saved != nil {
		if s.systemService != nil {
			_ = s.systemService.RecordAuditLog(ctx, saved.ID, user, "edit")
		}
		s.notifyWatchers(ctx, saved, user)
		s.indexDocument(saved.ID, saved.Content)
	}
	return err
}
