package blocks

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Scope struct{ Document, Block, Team, Project string }
type Invalid struct{ error }

func (i *Invalid) Unwrap() error { return i.error }

type Store struct {
	voter  map[[32]byte]bool
	db     *pgxpool.Pool
	mu     sync.Mutex
	memory map[Scope][]byte
}

func NewStore(db *pgxpool.Pool) *Store {
	return &Store{db: db, voter: map[[32]byte]bool{}, memory: map[Scope][]byte{}}
}

// Serialize the eligibility check, capacity checks and insert across replicas.
// Only the in-memory test repository uses a process-local lock.
func (s *Store) Execute(ctx context.Context, key Scope, uid string, manager bool, cmd Command) (View, error) {
	var tx pgx.Tx
	var raw []byte
	var err error
	args := []any{key.Document, key.Block, key.Team, key.Project}
	const where = " WHERE document_id=$1 AND block_id=$2 AND team_id=$3 AND project_id=$4"
	if s.db == nil {
		s.mu.Lock()
		defer s.mu.Unlock()
		raw = s.memory[key]
	} else {
		tx, err = s.db.Begin(ctx)
		if err != nil {
			return View{}, err
		}
		defer tx.Rollback(ctx)
		if (cmd.Operation == "configure" || cmd.Operation == "archive") && manager {
			_, err = tx.Exec(ctx, `INSERT INTO workspace_blocks(document_id,block_id,team_id,project_id,state) VALUES($1,$2,$3,$4,'{}') ON CONFLICT DO NOTHING`, args...)
			if err != nil {
				return View{}, err
			}
		}
		err = tx.QueryRow(ctx, "SELECT state FROM workspace_blocks"+where+" FOR UPDATE", args...).Scan(&raw)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return View{}, err
		}
	}
	var state State
	if len(raw) > 0 {
		if err = json.Unmarshal(raw, &state); err != nil {
			return View{}, err
		}
	}
	// A separate ledger prevents result exports and history from including voter IDs.
	var voted bool
	var digest [32]byte
	if state.Schema.Anonymous && !state.Schema.Repeat {
		rawKey, _ := json.Marshal([]string{key.Document, key.Block, key.Team, key.Project, uid})
		digest = sha256.Sum256(rawKey)
		if tx == nil {
			voted = s.voter[digest]
		} else if err = tx.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM workspace_eligibility"+where+" AND voter=$5)", append(args, digest[:])...).Scan(&voted); err != nil {
			return View{}, err
		}
		state.Eligibility = map[string]bool{uid: voted}
	}
	now := time.Now().UTC()
	changed := state.Tick(now)
	view, err := state.Apply(cmd, uid, manager, now)
	if err != nil {
		return View{}, &Invalid{err}
	}
	if changed || cmd.Operation != "" && cmd.Operation != "preview" {
		newVote := state.Schema.Anonymous && !voted && state.Eligibility[uid]
		if state.Schema.Anonymous {
			state.Eligibility = nil
		}
		data, err := json.Marshal(state)
		if err != nil {
			return View{}, err
		}
		if len(data) > 8<<20 {
			return View{}, &Invalid{errors.New("block capacity reached")}
		}
		if tx != nil {
			if _, err = tx.Exec(ctx, "UPDATE workspace_blocks SET state=$5,next_run=$6"+where, append(args, data, state.nextRun(now))...); err != nil {
				return View{}, err
			}
			if newVote {
				if _, err = tx.Exec(ctx, "INSERT INTO workspace_eligibility VALUES($1,$2,$3,$4,$5)", append(args, digest[:])...); err != nil {
					return View{}, err
				}
			}
			if err = tx.Commit(ctx); err != nil {
				return View{}, err
			}
		} else {
			if newVote {
				s.voter[digest] = true
			}
			s.memory[key] = data
		}
	}
	return view, nil
}
