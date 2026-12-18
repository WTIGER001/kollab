CREATE TABLE ai_budget (
    singleton boolean PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    input_rate double precision NOT NULL DEFAULT 0,
    output_rate double precision NOT NULL DEFAULT 0,
    monthly_limit double precision NOT NULL DEFAULT 0
);
INSERT INTO ai_budget DEFAULT VALUES;
CREATE TABLE ai_usage (
    month text NOT NULL,
    actor text NOT NULL,
    space text NOT NULL,
    capability text NOT NULL,
    requests bigint NOT NULL DEFAULT 0,
    failures bigint NOT NULL DEFAULT 0,
    estimated bigint NOT NULL DEFAULT 0,
    input_tokens bigint NOT NULL DEFAULT 0,
    output_tokens bigint NOT NULL DEFAULT 0,
    pending bigint NOT NULL DEFAULT 0,
    PRIMARY KEY (month, actor, space, capability)
);

CREATE TABLE review_jobs (
    id uuid PRIMARY KEY,
    owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    status text NOT NULL CHECK (status IN ('queued','paused','finished')),
    unread boolean NOT NULL DEFAULT false,
    lease_until timestamptz,
    lease_id uuid,
    data jsonb NOT NULL
);
CREATE INDEX review_jobs_owner ON review_jobs(owner_id,created_at DESC);
CREATE INDEX review_jobs_pending ON review_jobs(created_at) WHERE status='queued';
