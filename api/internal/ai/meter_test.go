package ai

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestMeterReservesAndSettles(t *testing.T) {
	m := NewMeter(nil)
	month := time.Now().UTC().Format("2006-01")
	ctx := WithMeter(WithActor(WithSpace(context.Background(), "project:docs"), "editor"), m)
	b := Budget{Input: 1, Output: 1, Limit: .005}
	if _, err := m.Report(ctx, month, &b); err != nil {
		t.Fatal(err)
	}
	first, finish, err := reserve(ctx, "Reviews", "hello", false)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := reserve(ctx, "Reviews", "hello", false); err != ErrBudget {
		t.Fatal("pending call not counted")
	}
	tokens(first, 9, 17)
	finish("ok", nil)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"ok"}}],"usage":{"prompt_tokens":5,"completion_tokens":11}}`))
	}))
	defer server.Close()
	if _, err := Generate(ctx, NewOpenAIClientWithConfig("synthetic", server.URL, "test"), "Reviews", "Hello"); err != nil {
		t.Fatal(err)
	}
	d, err := m.Report(ctx, month, nil)
	if err != nil || len(d.Rows) != 1 {
		t.Fatal(d, err)
	}
	row := d.Rows[0]
	if row.Actor != "editor" || row.Space != "project:docs" || row.Input != 14 || row.Output != 28 || row.Estimated != 0 || row.Requests != 2 || row.Pending != 0 {
		t.Fatal(row)
	}
}
