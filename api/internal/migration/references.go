package migration

import (
	"encoding/json"
	"encoding/xml"
	"fmt"
	"strings"
)

// Extract current page bodies only for XML-only exports. Never blend rendered
// HTML exports with XML copies of the same pages.
func entityPages(data []byte) ([]PreflightPage, error) {
	var entities confluenceEntities
	if err := xml.Unmarshal(data, &entities); err != nil {
		return nil, err
	}
	bodies := map[string][]string{}
	for _, o := range entities.Objects {
		if o.Class != "BodyContent" {
			continue
		}
		var id, body string
		for _, p := range o.Properties {
			switch p.Name {
			case "content":
				id = strings.TrimSpace(p.ID.Value)
			case "body":
				body = p.Text
			}
		}
		if id != "" && strings.TrimSpace(body) != "" {
			bodies[id] = append(bodies[id], body)
		}
	}
	var pages []PreflightPage
	for _, o := range entities.Objects {
		id := strings.TrimSpace(o.ID.Value)
		if o.Class != "Page" || len(bodies[id]) != 1 {
			continue
		}
		var title, status, version string
		for _, p := range o.Properties {
			switch p.Name {
			case "title":
				title = strings.TrimSpace(p.Text)
			case "contentStatus":
				status = p.Text
			case "version":
				version = p.Text
			}
		}
		if title == "" || status != "" && status != "current" {
			continue
		}
		if strings.ContainsAny(id, "/\\") || id == ".." {
			return nil, fmt.Errorf("invalid entity ID")
		}
		pages = append(pages, PreflightPage{SourcePath: "entities/" + id + ".xhtml", Title: title, SourceID: id, Version: version, Content: bodies[id][0]})
	}
	return pages, nil
}
func walkJSON(n node, visit func(node)) {
	visit(n)
	children, _ := n["content"].([]any)
	for _, child := range children {
		if v, ok := child.(map[string]any); ok {
			walkJSON(v, visit)
		}
	}
}
func includes(content string, visit func(node, node)) string {
	var root node
	if json.Unmarshal([]byte(content), &root) != nil {
		return content
	}
	walkJSON(root, func(n node) {
		attrs, _ := n["attrs"].(node)
		if n["type"] == "macroBlock" && attrs["type"] == "excerpt-include" {
			if cfg, ok := attrs["config"].(node); ok {
				visit(n, cfg)
			}
		}
	})
	data, _ := json.Marshal(root)
	return string(data)
}

// Plan sources before consumers without modifying already imported documents.
func orderSources(report *PreflightReport) {
	byTitle := map[string][]string{}
	byPath := map[string]PreflightPage{}
	ids := map[string]map[any]int{}
	for _, p := range report.Pages {
		byPath[p.SourcePath] = p
		title := strings.ToLower(p.Title)
		byTitle[title] = append(byTitle[title], p.SourcePath)
		ids[p.SourcePath] = map[any]int{}
		var root node
		if strings.Contains(p.Content, "\"excerpt\"") && json.Unmarshal([]byte(p.Content), &root) == nil {
			walkJSON(root, func(n node) {
				if n["type"] == "excerpt" {
					a, _ := n["attrs"].(node)
					ids[p.SourcePath][a["excerptId"]]++
				}
			})
		}
	}
	state := map[string]int{}
	var sorted []PreflightPage
	var visit func(string)
	visit = func(key string) {
		if state[key] != 0 {
			return
		}
		p, ok := byPath[key]
		if !ok {
			return
		}
		state[key] = 1
		if state[p.ParentSourcePath] == 1 {
			report.Issues = append(report.Issues, MigrationIssue{Level: "error", Code: "cyclic-parent", Entry: key, Message: "Cyclic hierarchy or include dependency"})
		} else {
			visit(p.ParentSourcePath)
		}
		if strings.Contains(p.Content, "importTitle") {
			p.Content = includes(p.Content, func(n, cfg node) {
				title, _ := cfg["importTitle"].(string)
				paths := byTitle[strings.ToLower(title)]
				if len(paths) == 1 && state[paths[0]] != 1 && ids[paths[0]][cfg["excerptId"]] == 1 {
					visit(paths[0])
					cfg["importPath"] = paths[0]
					delete(cfg, "importTitle")
					for _, m := range report.Instances {
						if m.SourcePath == key && m.ID == cfg["instance"] {
							m.Outcome = "editable"
							m.Reason = ""
							break
						}
					}
					return
				}
				replaceUnavailable(n)
			})
		}
		state[key] = 2
		sorted = append(sorted, p)
	}
	for _, p := range report.Pages {
		visit(p.SourcePath)
	}
	report.Pages = sorted
}
func replaceUnavailable(n node) {
	for k := range n {
		delete(n, k)
	}
	for k, v := range line("Included excerpt unavailable. Check the original page and excerpt name.") {
		n[k] = v
	}
}
func (p PreflightPage) ResolveSources(created map[string]string, instances []*Instance) string {
	if !strings.Contains(p.Content, "importPath") {
		return p.Content
	}
	return includes(p.Content, func(n, cfg node) {
		source, _ := cfg["importPath"].(string)
		if id := created[source]; id != "" {
			cfg["pageId"] = id
			delete(cfg, "importPath")
			delete(cfg, "instance")
			return
		}
		for _, m := range instances {
			if m.SourcePath == p.SourcePath && m.ID == cfg["instance"] {
				m.Outcome = "blocked"
				m.Reason = "Source page unavailable at import"
			}
		}
		replaceUnavailable(n)
	})
}
