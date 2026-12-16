package migration

import (
	"archive/zip"
	"encoding/json"
	"path"
	"strings"
)

// Include the converted content, parents, named excerpts and file hashes.
// A changed dependency requires a separate copy, even for identical XHTML.
func fingerprintPages(report *PreflightReport, files map[string][]*zip.File) {
	fingerprints := map[string]string{}

	for i, p := range report.Pages {
		parts := []string{p.SourcePath, p.SHA256, p.Title, p.Version, digest([]byte(p.Content))}
		reliable := true
		depend := func(key string) {
			if fingerprints[key] == "" {
				reliable = false
			}
			parts = append(parts, key, fingerprints[key])
		}
		if p.ParentSourcePath != "" {
			depend(p.ParentSourcePath)
		}
		if strings.Contains(p.Content, "importPath") {
			includes(p.Content, func(_ node, cfg node) {
				if key, ok := cfg["importPath"].(string); ok {
					depend(key)
				}
			})
		}
		for _, name := range p.AttachmentNames {
			fs := PageFiles(files[strings.ToLower(path.Base(name))], p.SourceID)
			if len(fs) != 1 {
				reliable = false
				break
			}
			f := fs[0]
			if report.Files[f.Name] == "" {
				reliable = false
				break
			}
			parts = append(parts, name, report.Files[f.Name])
		}
		if reliable {
			data, _ := json.Marshal(parts)
			fingerprints[p.SourcePath] = digest(data)
			report.Pages[i].Fingerprint = fingerprints[p.SourcePath]
		}
	}
}

// PageFiles favors the exporting page's attachment directory. Never substitute
// a different page's file when the export gives us an explicit owner.
func PageFiles(files []*zip.File, sourceID string) []*zip.File {
	if sourceID == "" {
		return files
	}
	var local, unscoped []*zip.File
	for _, f := range files {
		parts := strings.Split(path.Clean(f.Name), "/")
		scoped := false
		for i, part := range parts {
			if strings.EqualFold(part, "attachments") && i+2 < len(parts) {
				scoped = true
				if parts[i+1] == sourceID {
					local = append(local, f)
				}
				break
			}
		}
		if !scoped {
			unscoped = append(unscoped, f)
		}
	}
	if len(local) > 0 {
		return local
	}
	return unscoped
}
