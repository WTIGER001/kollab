import { create } from 'zustand';

import type { PreferenceChange } from "../services/api";

import { themePresetIds } from "../theme/presets";

const storageKeys = {
  themeMode: "kollab:theme-mode",
  themePreset: "kollab:theme-preset",
  pinnedSpaces: "kollab:pinned-spaces",
  compactPages: "kollab:compact-project-pages",
};

// Browser preferences are reserved for signed-out and mock sessions.
export function browserPreferences() {
  const read = (key: string) => {
    try { return globalThis.localStorage?.getItem(key); } catch { return null; }
  };
  const preset = read(storageKeys.themePreset);
  let pinnedSpaces: string[] = [];
  try {
    const stored = JSON.parse(read(storageKeys.pinnedSpaces) || "[]");
    if (Array.isArray(stored)) pinnedSpaces = stored.filter(value => typeof value === "string");
  } catch { /* Ignore malformed browser settings. */ }
  return {
    pinnedSpaces,
    themeMode: read(storageKeys.themeMode) === "light" ? "light" as const : "dark" as const,
    activeThemeId: preset && themePresetIds.has(preset) ? preset : "default",
    compactPages: read(storageKeys.compactPages) === "true",
  };
}

export function saveBrowserPreferences(change: PreferenceChange) {
  for (const [field, key] of Object.entries(storageKeys)) {
    const value = change[field as keyof PreferenceChange];
    if (value === undefined) continue;
    try { globalThis.localStorage?.setItem(key, Array.isArray(value) ? JSON.stringify(value) : String(value)); } catch { /* Storage is optional. */ }
  }
}

interface AppState {
  sidebarOpen: boolean;
  themeMode: "light" | "dark";
  activeThemeId: string;
  pinnedSpaces: string[];
  togglePin: (key: string) => void;
  compactPages: boolean;
  setCompactPages: (compact: boolean) => void;
  savePreferences: (change: PreferenceChange) => void;
  preferenceStatus: "browser" | "loading" | "saving" | "saved" | "error";
  helpOpen: boolean;
  createSpaceOpen: boolean;
  createSpaceInitialTab: 0 | 1;
  createSpaceTeamId: string | null;
  createPageOpen: boolean;
  developerMode: boolean;
  sidebarWidth: number;
  
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  setThemeMode: (mode: "light" | "dark") => void;
  toggleThemeMode: () => void;
  setActiveThemeId: (id: string) => void;
  setHelpOpen: (open: boolean) => void;
  setCreateSpaceOpen: (open: boolean) => void;
  openCreateSpace: (options?: { initialTab?: 0 | 1; teamId?: string | null }) => void;
  setCreatePageOpen: (open: boolean) => void;
  toggleDeveloperMode: () => void;
  setSidebarWidth: (width: number) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  sidebarOpen: true,
  ...browserPreferences(),
  savePreferences: saveBrowserPreferences,
  preferenceStatus: "browser",
  helpOpen: false,
  createSpaceOpen: false,
  createSpaceInitialTab: 0,
  createSpaceTeamId: null,
  createPageOpen: false,
  developerMode: false,
  sidebarWidth: 280,
  
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  setThemeMode: (mode) => {
    set({ themeMode: mode });
    get().savePreferences({ themeMode: mode });
  },
  toggleThemeMode: () => get().setThemeMode(get().themeMode === "light" ? "dark" : "light"),
  setActiveThemeId: (id) => {
    if (!themePresetIds.has(id)) return;
    set({ activeThemeId: id });
    get().savePreferences({ themePreset: id });
  },
  togglePin: key => {
    const current = get().pinnedSpaces;
    const pinnedSpaces = current.includes(key) ? current.filter(k => k !== key) : [...current, key];
    set({ pinnedSpaces });
    get().savePreferences({ pinnedSpaces });
  },
  setCompactPages: (compactPages) => {
    set({ compactPages });
    get().savePreferences({ compactPages });
  },
  setHelpOpen: (open) => set({ helpOpen: open }),
  setCreateSpaceOpen: (open) => set({ createSpaceOpen: open }),
  openCreateSpace: (options = {}) => set({
    createSpaceOpen: true,
    createSpaceInitialTab: options.initialTab ?? 0,
    createSpaceTeamId: options.teamId ?? null,
  }),
  setCreatePageOpen: (open) => set({ createPageOpen: open }),
  toggleDeveloperMode: () => set((state) => ({ developerMode: !state.developerMode })),
  setSidebarWidth: (width) => set({ sidebarWidth: width }),
}));
