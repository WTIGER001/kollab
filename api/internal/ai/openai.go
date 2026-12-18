package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
	"time"
)

type OpenAIClient struct {
	apiKey     string
	model      string
	embedModel string
	baseURL    string
	client     *http.Client
}

func NewOpenAIClient(apiKey string) *OpenAIClient {
	model := os.Getenv("OPENAI_MODEL")
	baseURL := os.Getenv("OPENAI_BASE_URL")
	return NewOpenAIClientWithConfig(apiKey, baseURL, model)
}

// NewOpenAIClientWithConfig creates an OpenAI-compatible client from server-side
// configuration. Empty model and base URL values use Kollab's safe defaults.
func NewOpenAIClientWithConfig(apiKey, baseURL, model string) *OpenAIClient {
	if model == "" {
		model = "gpt-5.6-sol"
	}
	embedModel := os.Getenv("OPENAI_EMBED_MODEL")
	if embedModel == "" {
		embedModel = "text-embedding-3-small"
	}
	baseURL = strings.TrimRight(baseURL, "/")
	if baseURL == "" {
		baseURL = "https://api.openai.com/v1"
	}
	return &OpenAIClient{
		apiKey:     apiKey,
		model:      model,
		embedModel: embedModel,
		baseURL:    baseURL,
		client: &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
			Timeout: 60 * time.Second,
		},
	}
}

type openAIMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type openAIChatRequest struct {
	Model     string          `json:"model"`
	Messages  []openAIMessage `json:"messages"`
	MaxTokens int             `json:"max_completion_tokens"`
}

type openAIChatChoice struct {
	Finish  string        `json:"finish_reason"`
	Message openAIMessage `json:"message"`
}

type openAIUsage struct {
	Input  int64 `json:"prompt_tokens"`
	Output int64 `json:"completion_tokens"`
}
type openAIChatResponse struct {
	Usage   openAIUsage        `json:"usage"`
	Choices []openAIChatChoice `json:"choices"`
}

func (c *OpenAIClient) GenerateText(ctx context.Context, prompt string) (string, error) {
	reqBody := openAIChatRequest{
		Model: c.model,
		Messages: []openAIMessage{
			{Role: "user", Content: prompt},
		},
		MaxTokens: 4096,
	}

	buf := new(bytes.Buffer)
	if err := json.NewEncoder(buf).Encode(reqBody); err != nil {
		return "", fmt.Errorf("failed to encode request: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/chat/completions", buf)
	if err != nil {
		return "", fmt.Errorf("failed to create request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+c.apiKey)

	resp, err := c.client.Do(req)
	if err != nil {
		return "", fmt.Errorf("failed to call OpenAI API: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("OpenAI API returned non-OK status: %d", resp.StatusCode)
	}

	var respBody openAIChatResponse
	if err := json.NewDecoder(resp.Body).Decode(&respBody); err != nil {
		return "", fmt.Errorf("failed to decode response: %w", err)
	}

	tokens(ctx, respBody.Usage.Input, respBody.Usage.Output)
	if len(respBody.Choices) == 0 {
		return "", fmt.Errorf("OpenAI API returned empty choices list")
	}

	choice := respBody.Choices[0]
	if (choice.Finish != "" && choice.Finish != "stop") || strings.TrimSpace(choice.Message.Content) == "" {
		return "", fmt.Errorf("incomplete generation")
	}
	return choice.Message.Content, nil
}

type openAIEmbedRequest struct {
	Model      string `json:"model"`
	Input      string `json:"input"`
	Dimensions int    `json:"dimensions,omitempty"`
}

type openAIEmbeddingData struct {
	Embedding []float32 `json:"embedding"`
}

type openAIEmbedResponse struct {
	Usage openAIUsage           `json:"usage"`
	Data  []openAIEmbeddingData `json:"data"`
}

func (c *OpenAIClient) GenerateTextEmbeddings(ctx context.Context, text string) ([]float32, error) {
	reqBody := openAIEmbedRequest{
		Model: c.embedModel,
		Input: text,
	}
	// We only request 768 dimensions if using text-embedding-3-small or text-embedding-3-large
	if c.embedModel == "text-embedding-3-small" || c.embedModel == "text-embedding-3-large" {
		reqBody.Dimensions = 768
	}

	buf := new(bytes.Buffer)
	if err := json.NewEncoder(buf).Encode(reqBody); err != nil {
		return nil, fmt.Errorf("failed to encode request: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/embeddings", buf)
	if err != nil {
		return nil, fmt.Errorf("failed to create request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+c.apiKey)

	resp, err := c.client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("failed to call OpenAI API: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("OpenAI API returned non-OK status: %d", resp.StatusCode)
	}

	var respBody openAIEmbedResponse
	if err := json.NewDecoder(resp.Body).Decode(&respBody); err != nil {
		return nil, fmt.Errorf("failed to decode response: %w", err)
	}

	tokens(ctx, respBody.Usage.Input, 0)
	if len(respBody.Data) == 0 {
		return nil, fmt.Errorf("OpenAI API returned empty embedding data list")
	}

	return respBody.Data[0].Embedding, nil
}
