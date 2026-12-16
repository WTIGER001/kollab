package postgres

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"kollab/api/internal/domain"
)

type PostgresThemeRepository struct {
	db *pgxpool.Pool
}

func NewPostgresThemeRepository(db *pgxpool.Pool) *PostgresThemeRepository {
	return &PostgresThemeRepository{db: db}
}

func (r *PostgresThemeRepository) GetDefaultTheme(ctx context.Context) (*domain.WorkspaceTheme, error) {
	row := r.db.QueryRow(ctx, `
		SELECT id, name, logo_url, light_mode, dark_mode, is_default
		FROM workspace_themes
		WHERE is_default = TRUE
		LIMIT 1
	`)

	var t domain.WorkspaceTheme
	var lightBytes, darkBytes []byte
	err := row.Scan(&t.ID, &t.Name, &t.LogoURL, &lightBytes, &darkBytes, &t.IsDefault)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, errors.New("default theme not found")
		}
		return nil, err
	}

	if err := json.Unmarshal(lightBytes, &t.LightMode); err != nil {
		return nil, err
	}
	if err := json.Unmarshal(darkBytes, &t.DarkMode); err != nil {
		return nil, err
	}

	return &t, nil
}

func (r *PostgresThemeRepository) SaveTheme(ctx context.Context, theme *domain.WorkspaceTheme) error {
	lightBytes, err := json.Marshal(theme.LightMode)
	if err != nil {
		return err
	}
	darkBytes, err := json.Marshal(theme.DarkMode)
	if err != nil {
		return err
	}

	_, err = r.db.Exec(ctx, `
		INSERT INTO workspace_themes (id, name, logo_url, light_mode, dark_mode, is_default)
		VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (id) DO UPDATE SET
			name = EXCLUDED.name,
			logo_url = EXCLUDED.logo_url,
			light_mode = EXCLUDED.light_mode,
			dark_mode = EXCLUDED.dark_mode,
			is_default = EXCLUDED.is_default
	`, theme.ID, theme.Name, theme.LogoURL, lightBytes, darkBytes, theme.IsDefault)
	return err
}

func (r *PostgresThemeRepository) GetUserPreference(ctx context.Context, userID string) (*domain.UserPreference, error) {
	row := r.db.QueryRow(ctx, `
		SELECT user_id, theme_mode, theme_preset, compact_pages, pinned_spaces, updated_at
		FROM user_preferences
		WHERE user_id = $1
	`, userID)

	var p domain.UserPreference
	err := row.Scan(&p.UserID, &p.ThemeMode, &p.ThemePreset, &p.CompactPages, &p.PinnedSpaces, &p.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		pref := domain.DefaultUserPreference(userID)
		return &pref, nil
	}
	if err != nil {
		return nil, err
	}
	return &p, nil
}

func (r *PostgresThemeRepository) SaveUserPreference(ctx context.Context, userID string, update domain.UserPreferenceUpdate) (*domain.UserPreference, error) {
	// Merge only submitted fields under the row lock, even when two devices save concurrently.
	var p domain.UserPreference
	err := r.db.QueryRow(ctx, `
        INSERT INTO user_preferences (user_id, theme_mode, theme_preset, compact_pages, pinned_spaces)
        VALUES ($1, COALESCE($2::text, 'dark'), COALESCE($3::text, 'default'), COALESCE($4::boolean, false), COALESCE($5::text[], '{}'))
        ON CONFLICT (user_id) DO UPDATE SET
            theme_mode = COALESCE($2, user_preferences.theme_mode),
            theme_preset = COALESCE($3, user_preferences.theme_preset),
            compact_pages = COALESCE($4, user_preferences.compact_pages),
            pinned_spaces = COALESCE($5, user_preferences.pinned_spaces),
            updated_at = NOW()
        RETURNING user_id, theme_mode, theme_preset, compact_pages, pinned_spaces, updated_at
    `, userID, update.ThemeMode, update.ThemePreset, update.CompactPages, update.PinnedSpaces).
		Scan(&p.UserID, &p.ThemeMode, &p.ThemePreset, &p.CompactPages, &p.PinnedSpaces, &p.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return &p, nil
}
