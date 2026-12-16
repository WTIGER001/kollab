-- Originals are isolated from attachments, previews, full text and shared links.
CREATE TABLE IF NOT EXISTS confluence_sources (
    archive_sha256 char(64) NOT NULL,
    team_id text NOT NULL,
    project_id text NOT NULL,
    owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    archive bytea NOT NULL,
    manifest jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (archive_sha256, team_id, project_id, owner_id)
);

-- Store separately from document revisions and public collaboration snapshots.
CREATE TABLE IF NOT EXISTS workspace_blocks (
    document_id varchar(255) NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    block_id text NOT NULL,
    team_id text NOT NULL,
    project_id text NOT NULL,
    state jsonb NOT NULL,
    PRIMARY KEY (document_id, block_id, team_id, project_id)
);

CREATE TABLE IF NOT EXISTS confluence_pilot_pages (
    batch_id uuid NOT NULL,
    document_id varchar(255) PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
    owner_id varchar(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    original_update timestamp NOT NULL,
    recorded_at timestamp NOT NULL DEFAULT now(),
    rolled_back_at timestamptz
);
CREATE INDEX IF NOT EXISTS confluence_pilot_batch ON confluence_pilot_pages(batch_id,owner_id);

ALTER TABLE workspace_blocks ADD COLUMN IF NOT EXISTS next_run timestamptz;
CREATE INDEX IF NOT EXISTS workspace_block_due ON workspace_blocks(next_run) WHERE next_run IS NOT NULL;

-- No answer IDs or submission times in the one-vote ledger.
CREATE TABLE IF NOT EXISTS workspace_eligibility (
    document_id varchar(255) NOT NULL,
    block_id text NOT NULL,
    team_id text NOT NULL,
    project_id text NOT NULL,
    voter bytea NOT NULL,
    PRIMARY KEY (document_id, block_id, team_id, project_id, voter),
    FOREIGN KEY (document_id, block_id, team_id, project_id)
        REFERENCES workspace_blocks ON DELETE CASCADE
);
