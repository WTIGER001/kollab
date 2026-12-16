package theme

import (
	"context"
	"errors"

	"kollab/api/internal/domain"
)

type ThemeService struct {
	repo domain.ThemeRepository
}

func NewThemeService(repo domain.ThemeRepository) *ThemeService {
	return &ThemeService{
		repo: repo,
	}
}

func (s *ThemeService) GetDefaultTheme(ctx context.Context) (*domain.WorkspaceTheme, error) {
	return s.repo.GetDefaultTheme(ctx)
}

func (s *ThemeService) UpdateTheme(ctx context.Context, theme *domain.WorkspaceTheme) error {
	if theme.ID == "" {
		theme.ID = "theme_default"
	}
	theme.IsDefault = true
	return s.repo.SaveTheme(ctx, theme)
}

func (s *ThemeService) GetUserPreference(ctx context.Context, userID string) (*domain.UserPreference, error) {
	if userID == "" {
		return nil, errors.New("userID is required")
	}
	return s.repo.GetUserPreference(ctx, userID)
}

func (s *ThemeService) UpdateUserPreference(ctx context.Context, userID string, update domain.UserPreferenceUpdate) (*domain.UserPreference, error) {
	if userID == "" {
		return nil, errors.New("userID is required")
	}
	if update == (domain.UserPreferenceUpdate{}) {
		return nil, errors.New("at least one preference is required")
	}
	if mode := update.ThemeMode; mode != nil && *mode != "light" && *mode != "dark" {
		return nil, errors.New("invalid themeMode")
	}
	if update.ThemePreset != nil {
		switch *update.ThemePreset {
		case "default", "fjord", "editorial", "grove", "neobrutal", "iris", "workbench", "bordeaux", "cobalt", "dune":
		default:
			return nil, errors.New("invalid themePreset")
		}
	}
	return s.repo.SaveUserPreference(ctx, userID, update)
}
