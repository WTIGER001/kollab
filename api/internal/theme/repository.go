package theme

import (
	"context"
	"slices"
	"sync"
	"time"

	"kollab/api/internal/domain"
)

type InMemoryThemeRepository struct {
	mu          sync.RWMutex
	theme       *domain.WorkspaceTheme
	preferences map[string]domain.UserPreference
}

func NewInMemoryThemeRepository() *InMemoryThemeRepository {
	defaultTheme := &domain.WorkspaceTheme{
		ID:      "theme_default",
		Name:    "Default Arkloud Theme",
		LogoURL: "",
		LightMode: domain.ColorScheme{
			Primary:       "#345b89",
			Secondary:     "#49667d",
			Background:    "#f5f7fa",
			Paper:         "#ffffff",
			TextPrimary:   "#182637",
			TextSecondary: "#526176",
			Border:        "#d6dee7",
			Accent:        "#216d72",
		},
		DarkMode: domain.ColorScheme{
			Primary:       "#94bcea",
			Secondary:     "#a1b4c8",
			Background:    "#151b24",
			Paper:         "#202936",
			TextPrimary:   "#e9eff7",
			TextSecondary: "#afbed0",
			Border:        "#374558",
			Accent:        "#79ccc3",
		},
		IsDefault: true,
	}

	return &InMemoryThemeRepository{
		theme:       defaultTheme,
		preferences: make(map[string]domain.UserPreference),
	}
}

func (r *InMemoryThemeRepository) GetDefaultTheme(ctx context.Context) (*domain.WorkspaceTheme, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.theme, nil
}

func (r *InMemoryThemeRepository) SaveTheme(ctx context.Context, theme *domain.WorkspaceTheme) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.theme = theme
	return nil
}

func (r *InMemoryThemeRepository) GetUserPreference(ctx context.Context, userID string) (*domain.UserPreference, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	pref, exists := r.preferences[userID]
	if !exists {
		pref = domain.DefaultUserPreference(userID)
	}
	pref.PinnedSpaces = slices.Clone(pref.PinnedSpaces)
	return &pref, nil
}

func (r *InMemoryThemeRepository) SaveUserPreference(ctx context.Context, userID string, update domain.UserPreferenceUpdate) (*domain.UserPreference, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	pref, exists := r.preferences[userID]
	if !exists {
		pref = domain.DefaultUserPreference(userID)
	}
	if update.ThemeMode != nil {
		pref.ThemeMode = *update.ThemeMode
	}
	if update.ThemePreset != nil {
		pref.ThemePreset = *update.ThemePreset
	}
	if update.PinnedSpaces != nil {
		pref.PinnedSpaces = slices.Clone(*update.PinnedSpaces)
	}
	if update.CompactPages != nil {
		pref.CompactPages = *update.CompactPages
	}
	pref.UpdatedAt = time.Now().UTC()
	r.preferences[userID] = pref
	pref.PinnedSpaces = slices.Clone(pref.PinnedSpaces)
	return &pref, nil
}
