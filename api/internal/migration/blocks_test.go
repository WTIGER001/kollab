package migration

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"os"
	"strings"
	"testing"
)

func inspectArchive(t *testing.T, entries map[string]string) *PreflightReport {
	t.Helper()
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	for k, v := range entries {
		f, err := z.Create(k)
		if err != nil {
			t.Fatal(err)
		}
		f.Write([]byte(v))
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	report, err := NewConfluenceImporter().Preflight(context.Background(), b.Bytes())
	if err != nil {
		t.Fatal(err)
	}
	return report
}
func TestNativeAndBlocked(t *testing.T) {
	src := `<title>Hub</title><p>Intro <strong>here</strong> <a href="https://example.org/">link</a></p><ac:structured-macro ac:macro-id="parent" ac:name="aura-tabs"><ac:rich-text-body>
 <ac:structured-macro ac:name="aura-tab"><ac:parameter ac:name="title">Overview</ac:parameter><ac:rich-text-body>
 <ac:structured-macro ac:name="info"><ac:rich-text-body><p>Read this</p></ac:rich-text-body></ac:structured-macro>
 </ac:rich-text-body></ac:structured-macro>
 </ac:rich-text-body></ac:structured-macro>
 <ac:structured-macro ac:name="expand"><ac:rich-text-body><p>Help</p></ac:rich-text-body></ac:structured-macro>
 <ac:structured-macro ac:name="status"><ac:parameter ac:name="title">Ready</ac:parameter></ac:structured-macro>
 <ac:structured-macro ac:name="code"><ac:plain-text-body><![CDATA[if x < 2]]></ac:plain-text-body></ac:structured-macro>
 <ac:structured-macro ac:name="scriptrunner"><ac:parameter ac:name="script">neverPublish</ac:parameter></ac:structured-macro>
 <ac:structured-macro ac:name="confiforms"/><ac:structured-macro ac:name="multivote"/><ac:structured-macro ac:name="assets"/>
 <ac:structured-macro ac:name="table-filter"><ac:rich-text-body><table><tr><th>Test</th></tr><tr><td>One</td></tr></table></ac:rich-text-body></ac:structured-macro>`
	r := inspectArchive(t, map[string]string{"p.xhtml": src})
	if len(r.Instances) != 11 || r.Instances[1].Parent != "parent" || r.Instances[10].Outcome != "editable" {
		t.Fatal(r.Instances)
	}
	body := r.Pages[0].Content
	for _, expected := range []string{"tabsContainer", "tabItem", "calloutPanel", "Read this", "detailsSummary", "inlineStatus", "codeBlock", "tableHeader", "table-report", "bold", "link"} {
		if !strings.Contains(body, expected) {
			t.Fatalf("missing %s in %s", expected, body)
		}
	}
	raw, _ := json.Marshal(r)
	if strings.Contains(body, "neverPublish") || bytes.Contains(raw, []byte("neverPublish")) {
		t.Fatal("published raw source")
	}
}
func TestImportExcerpts(t *testing.T) {
	source := `<title>Source</title><ac:structured-macro ac:name="multiexcerpt"><ac:parameter ac:name="MultiExcerptName">Plan</ac:parameter><ac:rich-text-body><p>One</p></ac:rich-text-body></ac:structured-macro>`
	include := `<title>Include</title><ac:structured-macro ac:name="multiexcerpt-include"><ac:parameter ac:name="MultiExcerptName">Plan</ac:parameter><ac:parameter ac:name="PageWithExcerpt"><ri:page ri:content-title="Source"/></ac:parameter></ac:structured-macro>`
	entries := map[string]string{"a.xhtml": include, "b.xhtml": source}
	r := inspectArchive(t, entries)
	if r.Pages[0].Title != "Source" {
		t.Fatal("incorrect ordering")
	}
	out := r.Pages[1].ResolveSources(map[string]string{"b.xhtml": "source-id"}, r.Instances)
	if !strings.Contains(out, `"pageId":"source-id"`) || !strings.Contains(out, excerptKey("Plan")) {
		t.Fatal(out)
	}
	if strings.Contains(r.Pages[1].ResolveSources(nil, r.Instances), "excerpt-include") {
		t.Fatal("unresolved reference")
	}
	entries["c.xhtml"] = source
	r = inspectArchive(t, entries)
	if strings.Contains(r.Pages[0].Content, "excerpt-include") {
		t.Fatal("ambiguous reference")
	}
}
func TestDiagramAttachments(t *testing.T) {
	source := `<ac:structured-macro ac:name="drawio"><ac:parameter ac:name="diagramName">Model</ac:parameter></ac:structured-macro><ac:structured-macro ac:name="gliffy"><ac:parameter ac:name="name">Overview</ac:parameter></ac:structured-macro>`
	entries := map[string]string{"p.xhtml": source, "attachments/Model.drawio": "<mxfile></mxfile>", "attachments/Overview.gliffy": `{"stage":{"objects":[{"id":1}]}}`}
	r := inspectArchive(t, entries)
	if r.Instances[0].Outcome != "editable" || r.Instances[1].Outcome != "read-only" {
		t.Fatal(r.Pages[0].Content)
	}
	entries["attachments/nested/Model.drawio"] = "<mxfile/>"
	if inspectArchive(t, entries).Instances[0].Outcome != "blocked" {
		t.Fatal("ambiguous file")
	}
}
func TestEntityBodies(t *testing.T) {
	xml := `<hibernate-generic><object class="Page"><id>42</id><property name="title">Readme</property><property name="version">3</property></object><object class="BodyContent"><property name="content"><id>42</id></property><property name="body"><![CDATA[<p>Recovered</p>]]></property></object></hibernate-generic>`
	r := inspectArchive(t, map[string]string{"entities.xml": xml})
	if len(r.Pages) != 1 || r.Pages[0].Version != "3" || r.Pages[0].SourceID != "42" || !strings.Contains(r.Pages[0].Content, "Recovered") {
		t.Fatalf("%+v", r)
	}
}

func TestBlockedNestedAndDuplicateIDs(t *testing.T) {
	r := inspectArchive(t, map[string]string{"a.xhtml": `<title>Report</title><ac:structured-macro ac:name="table-chart" ac:macro-id="repeated"><ac:rich-text-body><ac:structured-macro ac:name="info" ac:macro-id="repeated"/></ac:rich-text-body></ac:structured-macro>`, "attachments/doc.html": "Example"})
	if len(r.Pages) != 1 || len(r.Instances) != 2 || r.Instances[0].ID == r.Instances[1].ID || r.Instances[1].Outcome != "blocked" {
		t.Fatal(r)
	}
}

func TestBundledPilot(t *testing.T) {
	previous := map[string]string{}
	for _, name := range []string{"first", "changed"} {
		data, err := os.ReadFile("../../../examples/confluence-pilot/" + name + ".zip")
		if err != nil {
			t.Fatal(err)
		}
		report, err := NewConfluenceImporter().Preflight(context.Background(), data)
		if err != nil {
			t.Fatal(err)
		}
		counts := map[string]int{}
		for _, m := range report.Instances {
			counts[m.Outcome]++
		}
		if len(report.Pages) != 2 || len(report.Files) != 2 || counts["editable"] != 5 || counts["read-only"] != 1 || counts["blocked"] != 5 {
			t.Fatal(counts, report.Issues)
		}
		for _, p := range report.Pages {
			if p.Fingerprint == "" || name == "changed" && (previous[p.SourcePath] == p.Fingerprint) != (p.SourcePath == "rules.xhtml") {
				t.Fatal(p.SourcePath)
			}
			previous[p.SourcePath] = p.Fingerprint
		}
	}
}

func TestPageFiles(t *testing.T) {
	a := &zip.File{FileHeader: zip.FileHeader{Name: "export/attachments/42/map.gliffy"}}
	b := &zip.File{FileHeader: zip.FileHeader{Name: "attachments/43/map.gliffy"}}
	files := []*zip.File{a, b}
	if found := PageFiles(files, "42"); len(found) != 1 || found[0] != a {
		t.Fatal(found)
	}
	if len(PageFiles(files, "44")) != 0 || len(PageFiles(files, "")) != 2 || len(PageFiles([]*zip.File{a, a}, "42")) != 2 {
		t.Fatal("ambiguous or foreign owner")
	}
}

func TestNestedReportRetainsOneBinding(t *testing.T) {
	r := inspectArchive(t, map[string]string{"a.xhtml": `<title>Chart</title><ac:structured-macro ac:name="table-chart"><ac:rich-text-body><ac:structured-macro ac:name="table-filter"><ac:rich-text-body><table><tr><th>Name</th></tr><tr><td>Sample</td></tr></table></ac:rich-text-body></ac:structured-macro></ac:rich-text-body></ac:structured-macro>`})
	content := r.Pages[0].Content
	if !strings.Contains(content, "Nested source table recovered") || strings.Count(content, "table-report") != 1 || !strings.Contains(content, "Sample") {
		t.Fatal(content)
	}
}
