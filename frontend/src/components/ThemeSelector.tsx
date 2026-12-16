import { useContext, type CSSProperties } from "react";
import { Check } from "lucide-react";
import { ThemePresetsContext } from "../theme/presets";
import "../theme/gallery.css";

interface ThemeSelectorProps {
  activeThemeId: string;
  onSelectTheme: (id: string) => void;
  themeMode: "light" | "dark";
}

export function ThemeSelector({
  activeThemeId,
  onSelectTheme,
  themeMode,
}: ThemeSelectorProps) {
  const presets = useContext(ThemePresetsContext);
  return (
    <div className="theme-gallery" role="group" aria-label="Theme preset">
      <div className="theme-grid">
        {presets.map(({ id, name, colors, cssVariables }) => {
          const selected = activeThemeId === id;
          const scheme = colors[themeMode];
          // Scope each miniature independently of the surrounding active theme.
          const preview = {
            ...cssVariables,
            "--primary-color": scheme.primary,
            "--secondary-color": scheme.secondary,
            "--accent-color": scheme.accent,
            "--border-color": scheme.border,
            "--text-primary": scheme.textPrimary,
            "--text-secondary": scheme.textSecondary,
            "--panel-color": scheme.paper,
            "--bg-color": scheme.background,
          } as CSSProperties;
          return (
            <button
              key={id}
              type="button"
              className="theme-option"
              aria-label={`Select ${name}`}
              aria-pressed={selected}
              onClick={() => onSelectTheme(id)}
            >
              <span aria-hidden="true" className="theme-sample" style={preview}>
                <span className="sample-nav">
                  <span />
                  <span />
                  <span />
                  <span />
                </span>
                <span className="sample-canvas">
                  <span className="sample-title">Overview</span>
                  <span className="sample-chart">
                    <svg
                      viewBox="0 0 120 34"
                      preserveAspectRatio="none"
                      fill="none"
                    >
                      <path
                        d="M0 27 L16 20 L29 23 L49 12 L66 17 L82 7 L96 11 L120 1 V34 H0 Z"
                        fill="var(--primary-color)"
                        opacity=".12"
                      />
                      <path
                        d="M0 27 L16 20 L29 23 L49 12 L66 17 L82 7 L96 11 L120 1"
                        stroke="var(--primary-color)"
                        strokeWidth="2"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <span className="sample-legend">
                    <span />
                    <span />
                  </span>
                </span>
              </span>
              <span className="theme-caption">
                {name}
                {selected && (
                  <span className="theme-selected">
                    <Check size={13} strokeWidth={3} aria-hidden="true" />
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
