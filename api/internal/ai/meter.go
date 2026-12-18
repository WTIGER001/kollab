package ai

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type Budget struct {
	Input  float64 `json:"input"`
	Output float64 `json:"output"`
	Limit  float64 `json:"limit"`
}

func (b Budget) Valid() bool {
	return b.Input >= 0 && b.Output >= 0 && b.Limit >= 0 && b.Input <= 1e6 && b.Output <= 1e6 && b.Limit <= 1e9 && (b.Limit == 0 || b.Input > 0 && b.Output > 0)
}

type Dimensions struct {
	Month      string `json:"month"`
	Actor      string `json:"actor"`
	Space      string `json:"space"`
	Capability string `json:"capability"`
}
type UsageRow struct {
	Dimensions
	Requests  int64 `json:"requests"`
	Failures  int64 `json:"failures"`
	Estimated int64 `json:"estimated"`
	Input     int64 `json:"input"`
	Output    int64 `json:"output"`
	Pending   int64 `json:"pending"`
}
type Dashboard struct {
	Month  string     `json:"month"`
	Budget Budget     `json:"budget"`
	Rows   []UsageRow `json:"rows"`
}
type Meter struct {
	db     *pgxpool.Pool
	mu     sync.Mutex
	budget Budget
	rows   map[Dimensions]UsageRow
}

func NewMeter(db *pgxpool.Pool) *Meter { return &Meter{db: db, rows: map[Dimensions]UsageRow{}} }
func (m *Meter) Report(ctx context.Context, month string, b *Budget) (Dashboard, error) {
	d := Dashboard{Month: month, Rows: []UsageRow{}}
	if b != nil && !b.Valid() {
		return d, errors.New("invalid rates")
	}
	if m.db == nil {
		m.mu.Lock()
		defer m.mu.Unlock()
		if b != nil {
			m.budget = *b
		}
		d.Budget = m.budget
		for _, row := range m.rows {
			if row.Month == month {
				d.Rows = append(d.Rows, row)
			}
		}
		return d, nil
	}
	if b != nil {
		if _, err := m.db.Exec(ctx, "UPDATE ai_budget SET input_rate=$1,output_rate=$2,monthly_limit=$3", b.Input, b.Output, b.Limit); err != nil {
			return d, err
		}
	}
	if err := m.db.QueryRow(ctx, "SELECT input_rate,output_rate,monthly_limit FROM ai_budget").Scan(&d.Budget.Input, &d.Budget.Output, &d.Budget.Limit); err != nil {
		return d, err
	}
	rows, err := m.db.Query(ctx, `SELECT coalesce(u.username,a.actor),coalesce(p.name||' · '||a.space,t.name||' · '||a.space,a.space),a.capability,a.requests,a.failures,a.estimated,a.input_tokens,a.output_tokens,a.pending FROM ai_usage a
 LEFT JOIN users u ON u.id=a.actor LEFT JOIN projects p ON a.space='project:'||p.id LEFT JOIN teams t ON a.space='team:'||t.id WHERE month=$1 ORDER BY requests DESC`, month)
	if err != nil {
		return d, err
	}
	defer rows.Close()
	for rows.Next() {
		var row UsageRow
		row.Month = month
		if err := rows.Scan(&row.Actor, &row.Space, &row.Capability, &row.Requests, &row.Failures, &row.Estimated, &row.Input, &row.Output, &row.Pending); err != nil {
			return d, err
		}
		d.Rows = append(d.Rows, row)
	}
	return d, rows.Err()
}

type meterKey struct{}
type actorKey struct{}
type spaceKey struct{}
type countKey struct{}
type counts struct{ Input, Output int64 }

func WithMeter(ctx context.Context, m *Meter) context.Context {
	return context.WithValue(ctx, meterKey{}, m)
}
func WithActor(ctx context.Context, user string) context.Context {
	return context.WithValue(ctx, actorKey{}, user)
}
func WithSpace(ctx context.Context, space string) context.Context {
	return context.WithValue(ctx, spaceKey{}, space)
}
func Space(team, project string) string {
	if project != "" {
		return "project:" + project
	}
	if team != "" {
		return "team:" + team
	}
	return "Workspace"
}
func MergeSpace(prior, next string) string {
	if prior == "" || prior == next {
		return next
	}
	return "Multiple spaces"
}
func tokens(ctx context.Context, in, out int64) {
	if c, ok := ctx.Value(countKey{}).(*counts); ok && in > 0 && in < 1e9 && out >= 0 && out < 1e9 {
		c.Input = in
		c.Output = out
	}
}

var ErrBudget = errors.New("The estimated monthly AI spending limit would be exceeded.")
var ErrMeter = errors.New("AI usage tracking is unavailable. Retry later.")

func (b Budget) permits(in, out int64) bool {
	return b.Limit == 0 || float64(in)*b.Input+float64(out)*b.Output <= b.Limit*1e6
}

// Reserve before network I/O. A crashed process leaves a conservative charge
// in its UTC month. No database lock is held during the provider call.
func (m *Meter) charge(ctx context.Context, k Dimensions, in, out, failed, estimated int64, start bool) error {
	var requests, pending int64 = 0, -1
	if start {
		requests = 1
		pending = 1
	}
	if m.db == nil {
		m.mu.Lock()
		defer m.mu.Unlock()
		if start {
			a, b := in, out
			for _, row := range m.rows {
				if row.Month == k.Month {
					a += row.Input
					b += row.Output
				}
			}
			if !m.budget.permits(a, b) {
				return ErrBudget
			}
		}
		row := m.rows[k]
		row.Dimensions = k
		row.Requests += requests
		row.Failures += failed
		row.Input += in
		row.Output += out
		row.Estimated += estimated
		row.Pending += pending
		m.rows[k] = row
		return nil
	}
	tx, err := m.db.Begin(ctx)
	if err != nil {
		return ErrMeter
	}
	defer tx.Rollback(ctx)
	if start {
		var b Budget
		if tx.QueryRow(ctx, "SELECT input_rate,output_rate,monthly_limit FROM ai_budget FOR UPDATE").Scan(&b.Input, &b.Output, &b.Limit) != nil {
			return ErrMeter
		}
		if b.Limit > 0 {
			var a, z int64
			if tx.QueryRow(ctx, "SELECT coalesce(sum(input_tokens),0)::bigint,coalesce(sum(output_tokens),0)::bigint FROM ai_usage WHERE month=$1", k.Month).Scan(&a, &z) != nil {
				return ErrMeter
			}
			if !b.permits(a+in, z+out) {
				return ErrBudget
			}
		}
	}
	_, err = tx.Exec(ctx, `INSERT INTO ai_usage(month,actor,space,capability,requests,failures,estimated,input_tokens,output_tokens,pending) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
 ON CONFLICT(month,actor,space,capability) DO UPDATE SET requests=ai_usage.requests+$5,failures=ai_usage.failures+$6,estimated=ai_usage.estimated+$7,input_tokens=ai_usage.input_tokens+$8,output_tokens=ai_usage.output_tokens+$9,pending=ai_usage.pending+$10`, k.Month, k.Actor, k.Space, k.Capability, requests, failed, estimated, in, out, pending)
	if err != nil || tx.Commit(ctx) != nil {
		return ErrMeter
	}
	return nil
}
func reserve(ctx context.Context, feature, text string, embedding bool) (context.Context, func(string, error), error) {
	m, _ := ctx.Value(meterKey{}).(*Meter)
	if m == nil {
		return ctx, func(string, error) {}, nil
	}
	k := Dimensions{Month: time.Now().UTC().Format("2006-01"), Capability: feature}
	k.Actor, _ = ctx.Value(actorKey{}).(string)
	k.Space, _ = ctx.Value(spaceKey{}).(string)
	if k.Actor == "" {
		k.Actor = "Background"
	}
	if k.Space == "" {
		k.Space = "Workspace"
	}
	in, out := int64(len(text)+32), int64(4096)
	if embedding {
		out = 0
	}
	if err := m.charge(ctx, k, in, out, 0, 0, true); err != nil {
		return ctx, nil, err
	}
	c := &counts{}
	return context.WithValue(ctx, countKey{}, c), func(output string, err error) {
		var failed, estimated int64
		if err != nil {
			failed = 1
		}
		if c.Input == 0 {
			estimated = 1
			c.Input = int64(len(text)+3) / 4
			c.Output = int64(len(output)+3) / 4
			if err != nil {
				c.Input = in
				c.Output = out
			}
		}
		settle, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		// Settlement failure keeps the full reservation visible as pending.
		_ = m.charge(settle, k, c.Input-in, c.Output-out, failed, estimated, false)
	}, nil
}
