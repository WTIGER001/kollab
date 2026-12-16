import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { useAppStore } from "../store/useAppStore";
import { ThemeEngine } from "../theme/ThemeEngine";
import { presets } from "../theme/presets";
import { ThemeSelector } from "./ThemeSelector";

vi.mock("../services/api", () => ({
  fetchOIDCConfig: vi.fn().mockResolvedValue({ theme: null }),
}));

function Gallery() {
  const { activeThemeId, themeMode, setActiveThemeId } = useAppStore();
  return (
    <ThemeSelector
      activeThemeId={activeThemeId}
      themeMode={themeMode}
      onSelectTheme={setActiveThemeId}
    />
  );
}

describe("Theme picker", () => {
  it.each(["light", "dark"] as const)(
    "previews workspace colors and selects every %s preset by keyboard",
    async (mode) => {
      const user = userEvent.setup();
      const client = new QueryClient({
        defaultOptions: { queries: { staleTime: Infinity } },
      });
      const custom = "#815333";
      client.setQueryData(["oidcConfig"], {
        theme: { [mode + "Mode"]: { primary: custom } },
      });
      useAppStore.setState({ activeThemeId: "neobrutal", themeMode: mode });
      render(
        <QueryClientProvider client={client}>
          <ThemeEngine>
            <Gallery />
          </ThemeEngine>
        </QueryClientProvider>,
      );
      const gallery = within(
        screen.getByRole("group", { name: "Theme preset" }),
      );
      expect(gallery.getAllByRole("button")).toHaveLength(10);
      expect(
        gallery.getByRole("button", { pressed: true }),
      ).toHaveAccessibleName("Select Graphite");
      for (const preset of presets) {
        await user.tab();
        const button = gallery.getByRole("button", {
          name: "Select " + preset.name,
        });
        expect(button).toHaveFocus();
        const primary =
          preset.id === "default" ? custom : preset.colors[mode].primary;
        expect(
          button
            .querySelector<HTMLElement>(".theme-sample")
            ?.style.getPropertyValue("--primary-color"),
        ).toBe(primary);
        await user.keyboard("{Enter}");
        expect(gallery.getByRole("button", { pressed: true })).toBe(button);
        expect(
          document.documentElement.style.getPropertyValue("--primary-color"),
        ).toBe(primary);
        expect(useAppStore.getState().themeMode).toBe(mode);
      }
    },
  );
});
