package domain

import "testing"

func TestCapabilityInheritance(t *testing.T) {
	s := &SystemSettings{AICapabilities: AICapabilities{"server": {"reviews": "off", "web": "block"}, "team:t": {"reviews": "on", "web": "on", "indexing": "block"}, "project:p": {"reviews": "off", "indexing": "on"}}}
	if !s.AICapabilities.Valid() || !s.Enabled("assistant", "t", "") || !s.Enabled("reviews", "t", "") || s.Enabled("reviews", "t", "p") || s.Enabled("reviews", "other", "") || s.Enabled("web", "t", "") || s.Enabled("indexing", "t", "p") || s.Enabled("unknown", "", "") {
		t.Fatal("incorrect policy resolution")
	}
	s.AIPolicy = "disabled"
	if s.Enabled("reviews", "t", "") {
		t.Fatal("override escaped disable")
	}
}
