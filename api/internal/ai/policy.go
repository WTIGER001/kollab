package ai

import (
	"context"
	"errors"
	"kollab/api/internal/domain"
	"net/url"
	"os"
	"regexp"
	"sync"
)

var blocked = errors.New("AI processing is disabled by server policy")
var sensitive = regexp.MustCompile(`(?i)sk-[a-z0-9_-]{16,}|(?:bearer\s+|(?:api[_-]?key|password|secret|token)\s*[:=]\s*)[^\s,;"]+|(?s:-----BEGIN [^-]*PRIVATE KEY-----.*?-----END [^-]*PRIVATE KEY-----)`)

func Redact(text string) string { return sensitive.ReplaceAllString(text, "[redacted]") }

func LocalAllowed(client domain.LLMClient) bool {
	c, ok := client.(*OllamaClient)
	if !ok {
		return false
	}
	u, err := url.Parse(c.baseURL)
	return err == nil && (u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1" || u.Hostname() == "::1")
}
func Allowed(policy string, c domain.LLMClient) bool {
	return policy == "" || policy == "local" && LocalAllowed(c)
}

func Destination(c domain.LLMClient, embed bool) string {
	switch x := c.(type) {
	case *OpenAIClient:
		m := x.model
		if embed {
			m = x.embedModel
		}
		u, _ := url.Parse(x.baseURL)
		if u == nil {
			return "Invalid endpoint"
		}
		return "OpenAI · " + u.Host + " · " + m
	case *GeminiClient:
		m := x.model
		if embed {
			m = x.embedModel
		}
		return "Google Gemini · " + m
	case *OllamaClient:
		m := x.textModel
		if embed {
			m = x.embedModel
		}
		u, _ := url.Parse(x.baseURL)
		if u == nil {
			return "Invalid endpoint"
		}
		return "Ollama · " + u.Host + " · " + m
	}
	return "Custom"
}

type Stats struct {
	Requests int `json:"requests"`
	Failures int `json:"failures"`
	Bytes    int `json:"bytes"`
}

var usage = struct {
	sync.Mutex
	rows map[string]Stats
}{rows: make(map[string]Stats)}

func Usage() map[string]Stats {
	usage.Lock()
	defer usage.Unlock()
	result := map[string]Stats{}
	for k, v := range usage.rows {
		result[k] = v
	}
	return result
}
func record(feature string, n int, err error) {
	usage.Lock()
	defer usage.Unlock()
	row := usage.rows[feature]
	row.Requests++
	row.Bytes += n
	if err != nil {
		row.Failures++
	}
	usage.rows[feature] = row
}
func Generate(ctx context.Context, c domain.Generator, feature, text string) (string, error) {
	input := Redact(text)
	ctx, finish, e := reserve(ctx, feature, input, false)
	if e != nil {
		return "", e
	}
	output, err := c.GenerateText(ctx, input)
	finish(output, err)
	record(feature, len(input), err)
	return output, err
}

// Preserve the existing environment route for summaries and vectors even if
// the administrator enables a different provider for the editor.
type Background struct {
	Client   domain.LLMClient
	Settings domain.SystemService
}

func (b Background) permit(ctx context.Context) bool {
	s, err := b.Settings.GetSettings(ctx)
	return err == nil && s != nil && Allowed(s.AIPolicy, b.Client)
}
func (b Background) GenerateText(ctx context.Context, text string) (string, error) {
	if !b.permit(ctx) {
		return "", blocked
	}
	return Generate(ctx, b.Client, "Checkpoints", text)
}
func (b Background) GenerateTextEmbeddings(ctx context.Context, text string) ([]float32, error) {
	if !b.permit(ctx) {
		return nil, blocked
	}
	input := Redact(text)
	ctx, finish, e := reserve(ctx, "Search and indexing", input, true)
	if e != nil {
		return nil, e
	}
	v, err := b.Client.GenerateTextEmbeddings(ctx, input)
	finish("", err)
	record("Search and indexing", len(input), err)
	return v, err
}

func EnvironmentKey() string {
	if k := os.Getenv("OPENAI_API_KEY"); k != "" {
		return k
	}
	return os.Getenv("OPENAI_KEY")
}
