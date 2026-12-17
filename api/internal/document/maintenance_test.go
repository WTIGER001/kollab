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
