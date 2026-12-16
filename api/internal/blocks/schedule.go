package blocks

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

func (s *State) nextRun(now time.Time) *time.Time {
	var next *time.Time
	if s.Archived || len(s.Schema.Rules) == 0 {
		return nil
	}
	for _, r := range s.Records {
		if r.Status != "pending" {
			continue
		}
		for _, rule := range s.Schema.Rules {
			if rule.Trigger != "elapsed" || rule.Field != "" && !slices.Contains(r.Values[rule.Field], rule.Equals) {
				continue
			}
			at := time.Unix(r.Created+int64(rule.AfterHours)*3600, 0).UTC()
			if at.Before(now) {
				at = now
			}
			if next == nil || at.Before(*next) {
				next = &at
			}
		}
	}
	return next
}

// Process one block per transaction. A second replica either skips the
// row or sees its new deadline. A crash rolls back both effects together.
func (s *Store) RunDue(ctx context.Context, now time.Time) (bool, error) {
	if s.db == nil {
		return false, nil
	}
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer tx.Rollback(ctx)
	var key Scope
	var raw []byte
	err = tx.QueryRow(ctx, `SELECT b.document_id,b.block_id,b.team_id,b.project_id,b.state
 FROM workspace_blocks b JOIN documents d ON d.id=b.document_id
 WHERE b.next_run <= $1 AND d.deleted_at IS NULL
 AND b.team_id=coalesce(d.team_id,'') AND b.project_id=coalesce(d.project_id,'')
 ORDER BY b.next_run LIMIT 1 FOR UPDATE OF b SKIP LOCKED`, now).Scan(&key.Document, &key.Block, &key.Team, &key.Project, &raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	var state State
	if err = json.Unmarshal(raw, &state); err != nil {
		return false, err
	}
	state.Tick(now)
	raw, err = json.Marshal(state)
	if err != nil {
		return false, err
	}
	_, err = tx.Exec(ctx, `UPDATE workspace_blocks SET state=$5,next_run=$6
 WHERE document_id=$1 AND block_id=$2 AND team_id=$3 AND project_id=$4`,
		key.Document, key.Block, key.Team, key.Project, raw, state.nextRun(now))
	if err != nil {
		return false, err
	}
	return true, tx.Commit(ctx)
}

func (s *Store) RunSchedules(ctx context.Context) {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case now := <-ticker.C:
			batch, cancel := context.WithTimeout(ctx, 30*time.Second)
			for i := 0; i < 100; i++ {
				ran, err := s.RunDue(batch, now)
				if err != nil {
					log.Print("Workspace schedule failed. Retrying next minute.")
					break
				}
				if !ran {
					break
				}
			}
			cancel()
		}
	}
}
