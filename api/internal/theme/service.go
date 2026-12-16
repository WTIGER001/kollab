package theme

import (
	"context"
	"errors"
	"strings"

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
	if pins := update.PinnedSpaces; pins != nil {
		if len(*pins) > 500 {
			return nil, errors.New("too many pinned spaces")
		}
		seen := make(map[string]bool, len(*pins))
		for _, key := range *pins {
			kind, id, _ := strings.Cut(key, ":")
			if (kind != "team" && kind != "project") || id == "" || len(id) > 256 || strings.ContainsAny(id, " /:\x00\r\n\t") || seen[key] {
				return nil, errors.New("invalid pinnedSpaces")
			}
			seen[key] = true
		}
	}
	return s.repo.SaveUserPreference(ctx, userID, update)
}
