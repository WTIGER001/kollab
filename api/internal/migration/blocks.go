package migration

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"io"
	"net/url"
	"path"
	"regexp"
	"strconv"
	"strings"
	"time"

	"golang.org/x/net/html"
)

// A report describes the conversion of a single occurrence, never the product as a whole.
type Instance struct {
	AppKey        string `json:"appKey,omitempty"`
	AppVersion    string `json:"appVersion,omitempty"`
	SchemaVersion string `json:"schemaVersion,omitempty"`
	SourcePath    string `json:"sourcePath"`
	Name          string `json:"name"`
	ID            string `json:"id"`
	Parent        string `json:"parent,omitempty"`
	Outcome       string `json:"outcome"`
	Reason        string `json:"reason,omitempty"`
	Attachment    string `json:"attachment,omitempty"`
	Requirement   string `json:"requirement"`
}

type node = map[string]any
type element struct {
	tag, text string
	attrs     map[string]string
	children  []*element
}

func (n *element) child(name string) *element {
	for _, c := range n.children {
		if c.tag == name {
			return c
		}
	}
	return nil
}
func (n *element) value() string {
	var b strings.Builder
	var walk func(*element)
	walk = func(el *element) {
		b.WriteString(el.text)
		for _, c := range el.children {
			walk(c)
		}
	}
	if n != nil {
		walk(n)
	}
	return strings.TrimSpace(b.String())
}
func (n *element) param(names ...string) string {
	for _, c := range n.children {
		if c.tag != "ac:parameter" {
			continue
		}
		for _, key := range names {
			if strings.EqualFold(c.attrs["ac:name"], key) {
				return c.value()
			}
		}
	}
	return ""
}
func (n *element) isMacro() bool { return n.tag == "ac:structured-macro" || n.tag == "ac:macro" }

var cdata = regexp.MustCompile("(?s)<!\\[CDATA\\[(.*?)\\]\\]>")

// Use the tokenizer rather than the HTML tree builder to keep namespaced,
// self-closing and nested storage-format elements intact.
func parseStorage(src string) (*element, error) {
	src = cdata.ReplaceAllStringFunc(src, func(s string) string { return html.EscapeString(s[9 : len(s)-3]) })
	root := &element{}
	stack := []*element{root}
	t := html.NewTokenizer(strings.NewReader(src))
	for count := 0; ; count++ {
		if count > 200000 || len(stack) > 96 {
			return nil, fmt.Errorf("page exceeds structure limit")
		}
		k := t.Next()
		if k == html.ErrorToken {
			if t.Err() != io.EOF {
				return nil, t.Err()
			}
			break
		}
		tk := t.Token()
		parent := stack[len(stack)-1]
		switch k {
		case html.TextToken:
			parent.children = append(parent.children, &element{tag: "#", text: tk.Data})
		case html.StartTagToken, html.SelfClosingTagToken:
			e := &element{tag: tk.Data, attrs: map[string]string{}}
			for _, a := range tk.Attr {
				e.attrs[a.Key] = a.Val
			}
			parent.children = append(parent.children, e)
			switch e.tag {
			case "img", "hr", "br", "meta", "input", "link", "source", "wbr", "col", "area", "base":
				continue
			}
			if k == html.StartTagToken {
				stack = append(stack, e)
			}
		case html.EndTagToken:
			for j := len(stack) - 1; j > 0; j-- {
				if stack[j].tag == tk.Data {
					stack = stack[:j]
					break
				}
			}
		}
	}
	return root, nil
}
func block(kind string, children ...node) node {
	n := node{"type": kind}
	if len(children) > 0 {
		n["content"] = children
	}
	return n
}
func line(text string) node {
	if text == "" {
		return block("paragraph")
	}
	return block("paragraph", node{"type": "text", "text": text})
}
func widget(kind string, config node) node {
	return node{"type": "macroBlock", "attrs": node{"type": kind, "config": config}}
}
func digest(data []byte) string     { return fmt.Sprintf("%x", sha256.Sum256(data)) }
func excerptKey(name string) string { return "import-" + digest([]byte(strings.TrimSpace(name)))[:24] }
func first(values ...string) string {
	for _, v := range values {
		if v != "" {
			return v
		}
	}
	return ""
}
func nonEmpty(a []node) []node {
	if len(a) == 0 {
		return []node{line("")}
	}
	return a
}

type converter struct {
	sourceID  string
	file      string
	files     map[string][]*zip.File
	instances []*Instance
	index     map[*element]*Instance
	used      map[string]bool
	budget    int
}

func (c *converter) inventory(n *element, parent string) {
	if n.isMacro() {
		id := first(n.attrs["ac:macro-id"], fmt.Sprintf("occurrence-%d", len(c.instances)+1))
		if c.used[id] {
			base := id
			for suffix := len(c.instances) + 1; c.used[id]; suffix++ {
				id = fmt.Sprintf("%s-%d", base, suffix)
			}
		}
		c.used[id] = true
		instance := &Instance{
			AppKey:        first(n.attrs["ac:app-key"], n.attrs["ac:plugin-key"]),
			AppVersion:    first(n.attrs["ac:app-version"], n.attrs["ac:plugin-version"]),
			SchemaVersion: n.attrs["ac:schema-version"],
			SourcePath:    c.file, ID: id, Parent: parent,
			Name:    strings.ToLower(strings.TrimSpace(n.attrs["ac:name"])),
			Outcome: "blocked", Requirement: "M2", Reason: "No safe mapping or unsupported parent",
		}
		c.instances = append(c.instances, instance)
		c.index[n] = instance
		parent = id
	}
	for _, child := range n.children {
		c.inventory(child, parent)
	}
}
func (c *converter) nodes(n *element) []node {
	if n == nil {
		return nil
	}
	var out, inline []node
	flush := func() {
		if len(inline) > 0 {
			out = append(out, block("paragraph", inline...))
			inline = nil
		}
	}
	var visit func(*element, []node)
	visit = func(e *element, marks []node) {
		switch e.tag {
		case "#":
			if strings.TrimSpace(e.text) == "" && len(inline) == 0 {
				return
			}
			v := node{"type": "text", "text": e.text}
			if len(marks) > 0 {
				v["marks"] = marks
			}
			inline = append(inline, v)
			return
		case "br":
			inline = append(inline, block("hardBreak"))
			return
		case "title", "head", "script", "style", "iframe", "object", "noscript", "form", "ac:parameter", "ri:attachment":
			return
		case "b", "strong", "i", "em", "code", "s", "u", "a", "span":
			mark := map[string]string{"b": "bold", "strong": "bold", "i": "italic", "em": "italic", "s": "strike", "u": "underline", "code": "code"}[e.tag]
			if mark != "" {
				marks = append(append([]node{}, marks...), block(mark))
			}
			if e.tag == "a" {
				if u, err := url.Parse(e.attrs["href"]); err == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Host != "" {
					marks = append(append([]node{}, marks...), node{"type": "link", "attrs": node{"href": u.String()}})
				}
			}
			for _, x := range e.children {
				visit(x, marks)
			}
			return
		}
		flush()
		switch e.tag {
		case "ac:macro", "ac:structured-macro":
			out = append(out, c.macro(e))
		case "h1", "h2", "h3", "h4", "h5", "h6":
			if v := e.value(); v != "" {
				out = append(out, node{"type": "heading", "attrs": node{"level": int(e.tag[1] - '0')}, "content": []node{{"type": "text", "text": v}}})
			}
		case "hr":
			out = append(out, block("horizontalRule"))
		case "pre":
			b := line(e.value())
			b["type"] = "codeBlock"
			out = append(out, b)
		case "ul", "ol":
			var items []node
			for _, li := range e.children {
				if li.tag == "li" {
					a := nonEmpty(c.nodes(li))
					if a[0]["type"] != "paragraph" {
						a = append([]node{line("")}, a...)
					}
					items = append(items, block("listItem", a...))
				}
			}
			if len(items) > 0 {
				typ := "bulletList"
				if e.tag == "ol" {
					typ = "orderedList"
				}
				out = append(out, block(typ, items...))
			}
		case "table":
			var rows []node
			var scan func(*element)
			scan = func(parent *element) {
				for _, row := range parent.children {
					switch row.tag {
					case "thead", "tbody", "tfoot":
						scan(row)
					case "tr":
						var cells []node
						for _, cell := range row.children {
							if cell.tag == "td" || cell.tag == "th" {
								typ := "tableCell"
								if cell.tag == "th" {
									typ = "tableHeader"
								}
								cells = append(cells, block(typ, nonEmpty(c.nodes(cell))...))
							}
						}
						if len(cells) > 0 {
							rows = append(rows, block("tableRow", cells...))
						}
					}
				}
			}
			scan(e)
			if len(rows) > 0 {
				out = append(out, block("table", rows...))
			}
		case "blockquote":
			out = append(out, block("blockquote", nonEmpty(c.nodes(e))...))
		default:
			out = append(out, c.nodes(e)...)
		}
	}
	for _, e := range n.children {
		visit(e, nil)
	}
	flush()
	return out
}
func (c *converter) macro(e *element) node {
	m := c.index[e]
	name := m.Name
	body := e.child("ac:rich-text-body")
	title := e.param("title", "label", "name")
	key := digest([]byte(c.file + "#" + m.ID))[:20]
	done := func(req string, v node) node { m.Outcome = "editable"; m.Reason = ""; m.Requirement = req; return v }
	switch name {
	case "info", "note", "tip", "warning", "aura-panel", "panel":
		kind := name
		if strings.Contains(kind, "panel") {
			kind = "info"
		}
		return done("A2", node{"type": "calloutPanel", "attrs": node{"type": kind, "title": title}, "content": nonEmpty(c.nodes(body))})
	case "expand", "aura-expand":
		return done("A2", block("details", block("detailsSummary", node{"type": "text", "text": first(title, "Details")}), block("detailsContent", nonEmpty(c.nodes(body))...)))
	case "status", "aura-status":
		return done("A4", block("paragraph", node{"type": "inlineStatus", "attrs": node{"text": first(title, "Status"), "color": "blue"}}))
	case "code", "noformat":
		v := line(e.child("ac:plain-text-body").value())
		v["type"] = "codeBlock"
		return done("M3", v)
	case "aura-progress", "aura-progress-bar":
		if v, err := strconv.Atoi(strings.TrimSuffix(e.param("percent", "percentage", "progress", "value"), "%")); err == nil && v >= 0 && v <= 100 {
			return done("A4", widget("progress", node{"title": title, "percent": v}))
		}
	case "aura-countdown":
		if v, err := time.Parse(time.RFC3339, e.param("date", "targetDate")); err == nil {
			return done("A4", widget("countdown", node{"title": title, "date": v.UTC().Format(time.RFC3339)}))
		}
	case "aura-divider":
		return done("A2", block("horizontalRule"))
	case "aura-tabs", "aura-cards":
		if body == nil {
			break
		}
		container, item, child := "tabsContainer", "tabItem", "aura-tab"
		if name == "aura-cards" {
			container, item, child = "cardsGrid", "cardItem", "aura-card"
		}
		var items []node
		for _, tab := range body.children {
			if tab.tag == "#" && tab.value() == "" {
				continue
			}
			if !tab.isMacro() || tab.attrs["ac:name"] != child {
				return c.placeholder(m)
			}
		}
		for _, tab := range body.children {
			if !tab.isMacro() {
				continue
			}
			tid := fmt.Sprintf("%s-%d", key, len(items))
			t := c.index[tab]
			t.Outcome = "editable"
			t.Reason = ""
			t.Requirement = "A1"
			attrs := node{"tabId": tid, "label": first(tab.param("title", "label", "name"), "Tab")}
			if item == "cardItem" {
				attrs = node{"cardId": tid}
				t.Requirement = "A3"
			}
			content := c.nodes(tab.child("ac:rich-text-body"))
			if item == "cardItem" && tab.param("title") != "" {
				content = append([]node{line(tab.param("title"))}, content...)
			}
			items = append(items, node{"type": item, "attrs": attrs, "content": nonEmpty(content)})
		}
		if len(items) > 0 {
			return done(c.index[firstMacro(body)].Requirement, block(container, items...))
		}
	case "aura-button":
		href := e.param("url", "link", "href")
		if u, err := url.Parse(href); err == nil && u.Host != "" && (u.Scheme == "https" || u.Scheme == "http") {
			return done("A3", widget("aura-action", node{"title": first(title, e.param("text"), href), "url": href}))
		}
	case "aura-hero", "aura-hero-section":
		return done("A3", widget("hero", node{"title": title, "subtitle": body.value()}))
	case "excerpt", "multiexcerpt", "multi-excerpt":
		label := first(e.param("MultiExcerptName", "name", "excerptName", ""), title, "Excerpt")
		return done("E1", node{"type": "excerpt", "attrs": node{"excerptId": excerptKey(label), "name": label}, "content": nonEmpty(c.nodes(body))})
	case "excerpt-include", "multiexcerpt-include", "multi-excerpt-include", "multiexcerpt-fast-include":
		target := e.param("PageWithExcerpt", "page", "pageTitle", "")
		for _, v := range e.children {
			if p := v.child("ri:page"); p != nil {
				if p.attrs["ri:space-key"] != "" {
					m.Reason = "Cross-space reference requires approval"
					return c.placeholder(m)
				}
				target = p.attrs["ri:content-title"]
			}
		}
		label := first(e.param("MultiExcerptName", "name", "excerptName"), "Excerpt")
		m.Requirement = "E5"
		m.Reason = "Source must resolve uniquely in this archive"
		if target != "" {
			return widget("excerpt-include", node{"importTitle": target, "excerptId": excerptKey(label), "instance": m.ID})
		}
	case "drawio", "draw.io", "drawio-board", "gliffy":
		m.Requirement = "D4"
		if name == "gliffy" {
			m.Requirement = "G1"
		}
		filename := e.param("diagramName", "name", "filename", "diagram-name")
		m.Attachment = filename
		if filename == "" {
			break
		}
		var sources []*zip.File
		for _, suffix := range []string{"", ".drawio", ".xml", ".gliffy"} {
			sources = append(sources, c.files[strings.ToLower(path.Base(filename+suffix))]...)
		}
		sources = PageFiles(sources, c.sourceID)
		if len(sources) != 1 {
			m.Reason = "Missing or ambiguous diagram source"
			break
		}
		src := sources[0]
		m.Attachment = path.Base(src.Name)
		if src.UncompressedSize64 > 2<<20 || int(src.UncompressedSize64) > c.budget {
			m.Reason = "Diagram exceeds import budget"
			break
		}
		data, err := archiveEntryBytes(src)
		if err != nil {
			break
		}
		c.budget -= len(data)
		var gliffy struct {
			Stage struct {
				Objects []json.RawMessage `json:"objects"`
			} `json:"stage"`
		}
		if name == "gliffy" && json.Unmarshal(data, &gliffy) == nil && len(gliffy.Stage.Objects) > 0 {
			m.Outcome = "read-only"
			m.Reason = "Review conversion before editing"
			return widget("gliffy", node{"source": string(data), "title": filename})
		}
		var drawing struct{ XMLName xml.Name }
		if xml.Unmarshal(data, &drawing) == nil && (drawing.XMLName.Local == "mxfile" || drawing.XMLName.Local == "mxGraphModel") {
			xml := strings.TrimSpace(string(data))
			return done("D4", widget("drawio", node{"xml": xml, "title": filename}))
		}
	case "table-filter", "tablefilter", "table-chart", "pivot-table":
		m.Requirement = "T6"
		items := c.nodes(body)
		if len(items) == 1 && items[0]["type"] == "blockquote" {
			inner, _ := items[0]["content"].([]node)
			if len(inner) == 3 && inner[1]["type"] == "table" {
				attrs, _ := inner[2]["attrs"].(node)
				if attrs["type"] == "table-report" {
					m.Outcome = "read-only"
					m.Reason = "Nested source table recovered. Review the chart, filters and calculations."
					return block("blockquote", line(m.Reason), items[0])
				}
			}
		}
		if len(items) == 1 && items[0]["type"] == "table" {
			table := items[0]
			rows, _ := table["content"].([]node)
			if len(rows) == 0 {
				break
			}
			headers, _ := rows[0]["content"].([]node)
			table["attrs"] = node{"tableId": key}
			for i, cell := range headers {
				cell["attrs"] = node{"columnId": fmt.Sprintf("%s-col-%d", key, i)}
			}
			target := widget("table-report", node{"tableId": key, "agg": "count"})
			if (name == "table-filter" || name == "tablefilter") && len(e.param("filter", "filters", "defaultFilter")) == 0 {
				m.Outcome = "editable"
				m.Reason = "Live table recovered. Verify filter defaults."
			} else {
				m.Outcome = "read-only"
				m.Reason = "Rebuild saved filters and calculations."
			}
			return block("blockquote", line(m.Reason), table, target)
		}

	default:
		for prefix, req := range map[string]string{"multivote": "V5", "survey": "V5", "confiform": "F6", "scriptrunner": "S5", "assets": "J5", "insight": "J5", "aura": "A6", "table": "T6", "spreadsheet": "T5", "multiexcerpt": "E5"} {
			if strings.HasPrefix(name, prefix) {
				m.Requirement = req
			}
		}
	}
	return c.placeholder(m)
}
func firstMacro(body *element) *element {
	for _, child := range body.children {
		if child.isMacro() {
			return child
		}
	}
	return nil
}
func (c *converter) placeholder(m *Instance) node {
	return block("blockquote", line("Confluence block • "+m.Name+" • "+m.ID), line("Needs review. Recover the original from the source archive."))
}
func (c *converter) convert(src, title string) (string, error) {
	root, err := parseStorage(src)
	if err != nil {
		return "", err
	}
	c.index = make(map[*element]*Instance)
	c.used = map[string]bool{}
	c.inventory(root, "")
	nodes := c.nodes(root)
	blocked := map[string]bool{}
	for _, m := range c.instances {
		if blocked[m.Parent] {
			m.Outcome = "blocked"
			m.Reason = "Parent could not be converted"
		}
		blocked[m.ID] = m.Outcome == "blocked"
	}
	if len(nodes) == 0 {
		nodes = []node{line(title)}
	}
	if nodes[0]["type"] != "heading" {
		nodes = append([]node{{"type": "heading", "attrs": node{"level": 1}, "content": []node{{"type": "text", "text": title}}}}, nodes...)
	}
	data, err := json.Marshal(block("doc", nodes...))
	return string(data), err
}
func (c *ConfluenceImporter) ConvertXHTMLToTiptapAST(src, title string) string {
	result, err := (&converter{}).convert(src, title)
	if err != nil {
		return ""
	}
	return result
}
