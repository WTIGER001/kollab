package document

import (
	"encoding/json"
	"errors"
	"reflect"
	"strings"
)

const (
	InsertAfter      = "insertAfter"
	RewriteSection   = "rewriteSection"
	RestoreStructure = "restoreStructure"
)

// Only plain paragraphs can be combined into a rewrite. Any meaningful
// attributes, marks, multiple text leaves or embedded nodes form a boundary.
func plainParagraph(b tree, text string) bool {
	if b["type"] != "paragraph" || strings.ContainsAny(text, "\r\n") || strings.HasPrefix(text, "## ") || strings.HasPrefix(text, "### ") {
		return false
	}
	attrs, _ := b["attrs"].(map[string]any)
	for _, v := range attrs {
		if v != nil {
			return false
		}
	}
	children, _ := b["content"].([]any)
	if len(children) != 1 {
		return false
	}
	leaf, _ := children[0].(map[string]any)
	marks, _ := leaf["marks"].([]any)
	return leaf["type"] == "text" && leaf["text"] == text && len(marks) == 0 && leaf["attrs"] == nil
}

// Keep original passage IDs, even when consecutive paragraphs become one
// review unit. The model never chooses a block index or a deletion range.
func reviewUnits(root tree, pages []Passage, rewrite bool) []Passage {
	children, _ := root["content"].([]any)
	units := make([]Passage, 0, len(pages))
	for i, p := range pages {
		if p.block >= len(children) {
			continue
		}
		block, _ := children[p.block].(map[string]any)
		p.CanInsert = (block["type"] == "heading" || block["type"] == "paragraph") && (i+1 == len(pages) || pages[i+1].block != p.block)
		p.Section = rewrite && plainParagraph(block, p.Text)
		if p.Section && len(units) > 0 {
			prev := &units[len(units)-1]
			if prev.Section && prev.end+1 == p.block && len(prev.Text)+len(p.Text) < 6000 && p.block-prev.block < 12 {
				prev.Text += "\n" + p.Text
				prev.end = p.block
				continue
			}
		}
		units = append(units, p)
	}
	return units
}
func ReviewPassages(content string, rewrite bool) ([]Passage, error) {
	var pages []Passage
	root, err := visit(content, func(p Passage, _ tree) error { pages = append(pages, p); return nil })
	if err != nil {
		return nil, err
	}
	return reviewUnits(root, pages, rewrite), nil
}

// Parse only two heading levels and literal paragraphs. Never deserialize
// provider-supplied HTML, attributes, marks or editor JSON.
func newBlocks(text string) ([]any, error) {
	var blocks []any
	for _, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		if len(blocks) >= 64 || len(line) > 32000 {
			return nil, errors.New("new content is too long")
		}
		node := tree{"type": "paragraph"}
		for level := 2; level <= 3; level++ {
			prefix := strings.Repeat("#", level) + " "
			if strings.HasPrefix(line, prefix) {
				node["type"] = "heading"
				node["attrs"] = tree{"level": level}
				line = strings.TrimSpace(strings.TrimPrefix(line, prefix))
				break
			}
		}
		node["content"] = []any{tree{"type": "text", "text": line}}
		blocks = append(blocks, node)
	}
	if len(blocks) == 0 {
		return nil, errors.New("empty content")
	}
	return blocks, nil
}

func Patch(content string, edits []Edit) (string, error) {
	if len(edits) == 0 || len(edits) > 1000 {
		return "", errors.New("select 1–1000 changes")
	}
	if len(edits) == 1 && edits[0].Kind == RestoreStructure && edits[0].restore != "" {
		return edits[0].restore, nil
	}
	var pages []Passage
	leaves := map[int]tree{}
	root, err := visit(content, func(p Passage, node tree) error { pages = append(pages, p); leaves[p.ID] = node; return nil })
	if err != nil {
		return "", err
	}
	rewrite := false
	for _, e := range edits {
		// Group boundaries must be identical even if only an insertion from a
		// grouped passage was selected.
		if e.Kind == RewriteSection || (e.Kind == InsertAfter && e.ID > 0 && e.ID <= len(pages) && e.Before != pages[e.ID-1].Text) {
			rewrite = true
		}
	}
	all := map[int]Passage{}
	for _, p := range reviewUnits(root, pages, rewrite) {
		all[p.ID] = p
	}
	seen := map[int]bool{}
	added := map[int][]any{}
	rewritten := map[int][]any{}
	for _, e := range edits {
		p, ok := all[e.ID]
		if !ok || p.Text != e.Before {
			return "", errors.New("passage changed")
		}
		if strings.TrimSpace(e.After) == "" || len(e.After) > 128000 || strings.Contains(e.After, "://") || strings.ContainsRune(e.After, 0) || e.After == e.Before {
			return "", errors.New("invalid change")
		}
		if e.Kind == InsertAfter {
			if !p.CanInsert || added[p.end] != nil {
				return "", errors.New("invalid insertion point")
			}
			added[p.end], err = newBlocks(e.After)
			if err != nil {
				return "", err
			}
			continue
		}
		if seen[e.ID] {
			return "", errors.New("duplicate change")
		}
		seen[e.ID] = true
		switch e.Kind {
		case "":
			if p.end != p.block {
				return "", errors.New("invalid replacement range")
			}
			leaves[e.ID]["text"] = e.After
		case RewriteSection:
			if !p.Section {
				return "", errors.New("unsupported section")
			}
			rewritten[p.block], err = newBlocks(e.After)
			if err != nil {
				return "", err
			}
			for i := p.block + 1; i <= p.end; i++ {
				rewritten[i] = nil
			}
		default:
			return "", errors.New("unknown edit type")
		}
	}
	if len(added) > 0 || len(rewritten) > 0 {
		original, _ := root["content"].([]any)
		result := make([]any, 0, len(original))
		for i, block := range original {
			if replacement, ok := rewritten[i]; ok {
				result = append(result, replacement...)
			} else {
				result = append(result, block)
			}
			result = append(result, added[i]...)
		}
		root["content"] = result
	}
	out, err := json.Marshal(root)
	if err != nil || len(out) > 16<<20 {
		return "", errors.New("result exceeds page limit")
	}
	return string(out), nil
}

// Structural changes use one read-only inverse per page. The before and after
// strings are for display. Only checkpoint content can be restored.
func StructuralInverse(before, after, current string) (Edit, error) {
	var oldText, newText []string
	read := func(content string, text *[]string) (tree, error) {
		return visit(content, func(p Passage, _ tree) error {
			if text != nil {
				*text = append(*text, p.Text)
			}
			return nil
		})
	}
	_, e1 := read(before, &oldText)
	applied, e2 := read(after, &newText)
	live, e3 := read(current, nil)
	if e1 != nil || e2 != nil || e3 != nil || !reflect.DeepEqual(applied, live) {
		return Edit{}, errors.New("Page changed after this structural edit. Compare versions in History.")
	}
	return Edit{ID: 1, Kind: RestoreStructure, Before: strings.Join(newText, "\n"), After: strings.Join(oldText, "\n"), restore: before}, nil
}

// A text-only inverse is safe only when the shape and marks still match.
func StructureChanged(before, after string) bool {
	shape := func(content string) (tree, error) {
		return visit(content, func(_ Passage, node tree) error { node["text"] = ""; return nil })
	}
	a, e := shape(before)
	b, f := shape(after)
	return e != nil || f != nil || !reflect.DeepEqual(a, b)
}
