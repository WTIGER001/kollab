package domain

import "strings"

// Scope names are canonical IDs, never abbreviations. Only server admins
// manage defaults and exceptions. A block is inherited even by explicit grants.
type AICapabilities map[string]map[string]string

var features = map[string]bool{
	"assistant": true, "summaries": true, "indexing": true, "web": true,
	"reviews": false, "answers": false, "authoring": false, "discussion": false,
}

func (p AICapabilities) Valid() bool {
	for k, values := range p {
		if k != "server" && !(strings.HasPrefix(k, "team:") && len(k) > 5 || strings.HasPrefix(k, "project:") && len(k) > 8) {
			return false
		}
		for feature, mode := range values {
			if _, ok := features[feature]; !ok {
				return false
			}
			if mode != "on" && mode != "off" && mode != "block" {
				return false
			}
		}
	}
	return true
}

func (s *SystemSettings) Enabled(feature, team, project string) bool {
	if s == nil || s.AIPolicy == "disabled" || feature == "web" && s.AIPolicy == "local" {
		return false
	}
	enabled, ok := features[feature]
	if !ok {
		return false
	}
	for _, scope := range []string{"server", "team:" + team, "project:" + project} {
		switch s.AICapabilities[scope][feature] {
		case "block":
			return false
		case "off":
			enabled = false
		case "on":
			enabled = true
		}
	}
	return enabled
}
