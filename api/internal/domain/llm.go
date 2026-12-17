package domain

import "context"

type Generator interface {
	GenerateText(ctx context.Context, prompt string) (string, error)
}

type Embedder interface {
	GenerateTextEmbeddings(ctx context.Context, text string) ([]float32, error)
}

type LLMClient interface {
	Generator
	Embedder
}
