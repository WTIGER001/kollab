-- Private, revision-bound previews. Applied change receipts are document versions.
CREATE TABLE maintenance_previews (
 owner_id text REFERENCES users(id) ON DELETE CASCADE,
 set_id uuid NOT NULL,
 document_id text REFERENCES documents(id) ON DELETE CASCADE,
 data jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner_id,set_id,document_id)
);
CREATE INDEX maintenance_by_owner ON maintenance_previews(owner_id,created_at DESC);
CREATE TABLE maintenance_collections (
 id uuid PRIMARY KEY,
 owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 data jsonb NOT NULL
);
CREATE INDEX maintenance_collections_owner ON maintenance_collections(owner_id);
