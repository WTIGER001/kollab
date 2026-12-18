package postgres

import (
	"crypto/sha256"
	"encoding/hex"
	"os"
	"strings"
	"testing"
)

func TestUpgradeOriginalSyncMigrationPreservesWorkspace(t *testing.T) {
	db, ctx := setupTestDB(t)
	original, err := os.ReadFile("testdata/0015_original.sql")
	if err != nil {
		t.Fatal(err)
	}
	digest := sha256.Sum256(original)
	legacyChecksum := hex.EncodeToString(digest[:])
	if legacyChecksum != "743ba887ea3b6a7cbf1ce8f55d8f324e2cd0a1f68b7e3b2e614fa770c0ce3b4d" {
		t.Fatal("legacy fixture does not match the deployed bytes")
	}
	var originalTeams, originalPages int
	if err = db.QueryRow(ctx, "SELECT (SELECT count(*) FROM teams),(SELECT count(*) FROM documents)").Scan(&originalTeams, &originalPages); err != nil {
		t.Fatal(err)
	}
	// Simulate the original deployed functions and ledger, retaining real data.
	funcs := string(original[strings.Index(string(original), "CREATE FUNCTION replication_key"):])
	funcs = strings.ReplaceAll(funcs, "CREATE FUNCTION ", "CREATE OR REPLACE FUNCTION ")
	if _, err = db.Exec(ctx, funcs); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, "DELETE FROM schema_migrations WHERE version='0016'; UPDATE schema_migrations SET checksum='"+legacyChecksum+"' WHERE version='0015'"); err != nil {
		t.Fatal(err)
	}
	if err = Migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	if err = Migrate(ctx, db); err != nil {
		t.Fatalf("upgrade is not idempotent: %v", err)
	}
	var teams, pages int
	if err = db.QueryRow(ctx, "SELECT (SELECT count(*) FROM teams),(SELECT count(*) FROM documents)").Scan(&teams, &pages); err != nil || teams != originalTeams || pages != originalPages {
		t.Fatal("upgrade changed workspace records")
	}
	var key string
	if err = db.QueryRow(ctx, `SELECT replication_key('principal_roles','{"id":1,"sync_id":"portable-id"}'::jsonb)`).Scan(&key); err != nil || !strings.Contains(key, "portable-id") {
		t.Fatalf("functions not upgraded: %s %v", key, err)
	}
	var checksum string
	if err = db.QueryRow(ctx, "SELECT checksum FROM schema_migrations WHERE version='0015'").Scan(&checksum); err != nil || checksum != "72ff756738e65937330506c950369d09c1c41a7830df63cffa628d5d1233de5e" {
		t.Fatal("ledger not canonicalized")
	}
	// A random mismatch must continue to block startup.
	if _, err = db.Exec(ctx, "UPDATE schema_migrations SET checksum='unknown' WHERE version='0015'"); err != nil {
		t.Fatal(err)
	}
	if err = Migrate(ctx, db); err == nil || !strings.Contains(err.Error(), "checksum mismatch") {
		t.Fatal("unknown checksum accepted")
	}
}

func TestSlateMigrationPreservesWorkspacePalette(t *testing.T) {
	db, ctx := setupTestDB(t)
	var light, dark string
	readPalette := func() {
		t.Helper()
		if err := db.QueryRow(ctx, `SELECT light_mode->>'primary', dark_mode->>'primary' FROM workspace_themes WHERE is_default`).Scan(&light, &dark); err != nil {
			t.Fatal(err)
		}
	}
	readPalette()
	if light != "#345b89" || dark != "#94bcea" {
		t.Fatalf("expected Slate seed, got %s %s", light, dark)
	}
	if _, err := db.Exec(ctx, `DELETE FROM schema_migrations WHERE version='0021';
        UPDATE workspace_themes SET light_mode=jsonb_set(light_mode,'{primary}','"#123456"'), dark_mode='{"primary":"#5b5bd6","secondary":"#6366f1","background":"#15171c","paper":"#20232b","textPrimary":"#ffffff","textSecondary":"#cbd5e1","border":"#334155","accent":"#3b82f6"}'::jsonb WHERE is_default`); err != nil {
		t.Fatal(err)
	}
	if err := Migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	readPalette()
	if light != "#123456" || dark != "#5b5bd6" {
		t.Fatalf("overwrote workspace palette: %s %s", light, dark)
	}
}

func TestAvatarUpgradeAndAccountLifecycle(t *testing.T) {
	db, ctx := setupTestDB(t)
	if _, err := db.Exec(ctx, `DROP TABLE user_avatars;
		DELETE FROM schema_migrations WHERE version='0024';
		INSERT INTO users (id, username, display_name) VALUES ('avatar-owner','avatar-owner','Before')`); err != nil {
		t.Fatal(err)
	}
	if err := Migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	repo := NewPostgresUserRepository(db)
	u, err := repo.GetByID(ctx, "avatar-owner")
	if err != nil || u.DisplayName != "Before" {
		t.Fatalf("upgrade changed identity: %v", err)
	}
	if data, err := repo.GetAvatar(ctx, u.ID); err != nil || data != nil {
		t.Fatalf("expected initials after upgrade: %v", err)
	}
	if err := repo.SetAvatar(ctx, u.ID, []byte("thumbnail")); err != nil {
		t.Fatal(err)
	}
	u.DisplayName = "After"
	if err := repo.Upsert(ctx, u); err != nil {
		t.Fatal(err)
	}
	if data, err := repo.GetAvatar(ctx, u.ID); err != nil || string(data) != "thumbnail" {
		t.Fatalf("identity refresh lost avatar: %v", err)
	}
	if err := repo.Delete(ctx, u.ID); err != nil {
		t.Fatal(err)
	}
	if data, err := repo.GetAvatar(ctx, u.ID); err != nil || data != nil {
		t.Fatalf("expected cascading avatar removal: %v", err)
	}
}
