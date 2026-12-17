package document

import (
	"strings"
	"testing"
)

func TestMaintenancePreservesRichContent(t *testing.T) {
	protected := `{"type":"text","marks":[{"type":"comment","attrs":{"id":"123"}}],"text":"Java 17"}`
	body := `{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Java 17","marks":[{"type":"bold"}]},` + protected + `]}, {"type":"codeBlock","content":[{"type":"text","text":"Java 17"}]},{"type":"macroBlock","attrs":{"id":9007199254740993,"name":"Java 17"}}]}`
	pages, err := Passages(body)
	if err != nil || len(pages) != 1 {
		t.Fatal(pages, err)
	}
	changes, err := Exact(pages, "java [0-9]+", "Java 21", true, true, true)
	if err != nil || len(changes) != 1 {
		t.Fatal(changes, err)
	}
	after, err := Patch(body, changes)
	if err != nil || strings.Count(after, "Java 17") != 3 || !strings.Contains(after, "9007199254740993") || !strings.Contains(after, "Java 21") {
		t.Fatal(after, err)
	}
	if _, err = Patch(after, changes); err == nil {
		t.Fatal("stale patch accepted")
	}
	if _, err = Patch(body, append(changes, changes...)); err == nil {
		t.Fatal("duplicate accepted")
	}
	if _, err = Exact(pages, "a*", "", false, true, false); err == nil {
		t.Fatal("empty match accepted")
	}
}

func TestReviewBlockBoundariesAndUndo(t *testing.T) {
	body := `{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"One"}]},{"type":"paragraph","content":[{"type":"text","text":"Two"}]},{"type":"codeBlock","content":[{"type":"text","text":"opaque"}]},{"type":"paragraph","content":[{"type":"text","text":"Three","marks":[{"type":"bold"}]}]},{"type":"paragraph","content":[{"type":"text","text":"Four"}]},{"type":"paragraph","content":[{"type":"text","text":"Five"}]},{"type":"blockquote","content":[{"type":"paragraph","content":[{"type":"text","text":"Nested"}]}]}]}`
	units, err := ReviewPassages(body, true)
	if err != nil || len(units) != 4 || !units[0].Section || units[1].ID != 3 || units[1].Section || units[3].CanInsert || units[2].Text != "Four\nFive" {
		t.Fatalf("%+v %v", units, err)
	}
	rewrite := Edit{ID: 1, Before: "One\nTwo", After: "Two then one", Kind: RewriteSection}
	add := Edit{ID: 1, Before: rewrite.Before, After: "## Example\nFirst step\nSecond step", Kind: InsertAfter}
	other := Edit{ID: 4, Before: units[2].Text, After: "Next steps", Kind: InsertAfter}
	after, err := Patch(body, []Edit{other, rewrite, add})
	if err != nil || !strings.Contains(after, `"level":2`) || !strings.Contains(after, "opaque") || !strings.Contains(after, "bold") || !StructureChanged(body, after) {
		t.Fatal(after, err)
	}
	ps, _ := Passages(after)
	if len(ps) != 9 || ps[0].Text != "Two then one" || ps[1].Text != "Example" || ps[2].Text != "First step" || ps[4].Text != "Three" || ps[7].Text != "Next steps" {
		t.Fatal(ps)
	}
	independent, err := Patch(body, []Edit{add, other})
	if err != nil || !strings.Contains(independent, "One") || !strings.Contains(independent, "Next steps") {
		t.Fatal(independent, err)
	}
	inverse, err := StructuralInverse(body, after, after)
	if err != nil {
		t.Fatal(err)
	}
	restored, err := Patch(after, []Edit{inverse})
	if err != nil || restored != body {
		t.Fatal(restored, err)
	}
	if _, err := StructuralInverse(body, after, strings.Replace(after, "First step", "Changed", 1)); err == nil {
		t.Fatal("revert overwrote edits")
	}
	for _, bad := range [][]Edit{
		{add, add}, {add, {ID: 6, Before: "Nested", After: "extra", Kind: InsertAfter}},
		{{ID: 3, Before: "Three", After: "extra", Kind: RewriteSection}},
		{{ID: 1, Before: "One", After: "extra", Kind: RestoreStructure}},
		{{ID: 1, Before: "One", After: "extra", Kind: "unsupported"}},
		{{ID: 1, Before: "One", After: strings.Repeat("paragraph\n", 65), Kind: InsertAfter}},
	} {
		if _, err := Patch(body, bad); err == nil {
			t.Fatal("invalid edits", bad)
		}
	}
}

func TestReviewInsertionAndCorrection(t *testing.T) {
	body := `{"type":"doc","content":[{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Example"}]},{"type":"paragraph","content":[{"type":"text","text":"Details"}]}]}`
	edit := Edit{ID: 1, Before: "Example", After: "Usage example"}
	insert := Edit{ID: 1, Before: "Example", After: "Try a sample.", Kind: InsertAfter}
	out, err := Patch(body, []Edit{insert, edit})
	if err != nil {
		t.Fatal(err)
	}
	pages, _ := Passages(out)
	if len(pages) != 3 || pages[0].Text != edit.After || pages[1].Text != insert.After || pages[2].Text != "Details" {
		t.Fatal(pages)
	}
	corrected, _ := Patch(body, []Edit{edit})
	if StructureChanged(body, corrected) {
		t.Fatal("ordinary text correction requires a full rollback")
	}
}
