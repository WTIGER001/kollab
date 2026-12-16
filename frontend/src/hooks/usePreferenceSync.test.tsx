import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PersonalSettingsView } from "../components/PersonalSettingsView";
import { fetchUserPreferences, updateUserPreferences, type UserPreference } from "../services/api";
import { useAppStore } from "../store/useAppStore";
import { useToastStore } from "../store/useToastStore";
import { usePreferenceSync } from "./usePreferenceSync";

vi.mock("../services/api", () => ({ fetchUserPreferences: vi.fn(), updateUserPreferences: vi.fn() }));
vi.mock("../components/TagsManager", () => ({ TagsManager: () => null }));
vi.mock("../components/IntegrationsManager", () => ({ IntegrationsManager: () => null }));

const initial: UserPreference = {
  userId: "one", themeMode: "light", themePreset: "workbench", compactPages: true, updatedAt: "2026-01-01",
};

function Settings({ userId }: { userId?: string | null }) {
  usePreferenceSync(userId);
  return <PersonalSettingsView username="sample" displayName="Sample" onBack={vi.fn()} personalPagesCount={0} />;
}

function openSettings() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = (userId?: string | null) => (
    <QueryClientProvider client={client}><Settings userId={userId} /></QueryClientProvider>
  );
  const result = render(view("one"));
  return { ...result, switchAccount: (userId?: string | null) => result.rerender(view(userId)) };
}

const modeButton = (name: string) => screen.getByRole("button", { name });
const radio = (name: string) => screen.getByRole("radio", { name });
const waitForSave = () => screen.findByText(/Changes save automatically/);

describe("account preferences", () => {
  afterEach(() => {
    vi.resetAllMocks();
    useToastStore.getState().hideToast();
  });

  it("restores a saved account, updates only changed fields and hydrates a fresh client", async () => {
    let saved = initial;
    vi.mocked(fetchUserPreferences).mockImplementation(async () => saved);
    vi.mocked(updateUserPreferences).mockImplementation(async change => (saved = { ...saved, ...change }));
    const first = openSettings();
    await waitForSave();
    expect(radio("Compact list")).toBeChecked();
    expect(modeButton("Light")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Select Workbench/ })).toHaveAttribute("aria-pressed", "true");
    expect(updateUserPreferences).not.toHaveBeenCalled();

    fireEvent.click(radio("Grid"));
    await waitForSave();
    fireEvent.click(screen.getByRole("button", { name: /Select Editorial/ }));
    await waitForSave();
    act(() => useAppStore.getState().toggleThemeMode());
    await waitForSave();
    expect(vi.mocked(updateUserPreferences).mock.calls).toEqual([
      [{ compactPages: false }], [{ themePreset: "editorial" }], [{ themeMode: "dark" }],
    ]);
    expect(localStorage.setItem).not.toHaveBeenCalled();
    first.unmount();
    openSettings();
    await waitForSave();
    expect(radio("Grid")).toBeChecked();
    expect(modeButton("Dark")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Select Editorial/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("saves pins independently and restores them for a fresh client", async () => {
    let saved = initial;
    vi.mocked(fetchUserPreferences).mockImplementation(async () => saved);
    vi.mocked(updateUserPreferences).mockImplementation(async patch => saved = { ...saved, ...patch });
    const first = openSettings();
    await waitForSave();
    act(() => useAppStore.getState().togglePin("project:abc"));
    await waitForSave();
    expect(updateUserPreferences).toHaveBeenCalledWith({pinnedSpaces:["project:abc"]});
    first.unmount();
    openSettings();
    await waitForSave();
    expect(useAppStore.getState().pinnedSpaces).toEqual(["project:abc"]);
    act(() => useAppStore.getState().togglePin("project:abc"));
    await waitForSave();
    expect(saved.pinnedSpaces).toEqual([]);
  });

  it("queues rapid edits without replacing newer selections with an earlier response", async () => {
    vi.mocked(fetchUserPreferences).mockResolvedValue(initial);
    let finish!: (value: UserPreference) => void;
    vi.mocked(updateUserPreferences)
      .mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce({ ...initial, themeMode: "dark", compactPages: false, themePreset: "editorial" });
    openSettings();
    await waitForSave();
    fireEvent.click(modeButton("Dark"));
    fireEvent.click(radio("Grid"));
    fireEvent.click(screen.getByRole("button", { name: /Select Editorial/ }));
    expect(updateUserPreferences).toHaveBeenCalledTimes(1);
    finish({ ...initial, themeMode: "dark" });
    await waitForSave();
    expect(updateUserPreferences).toHaveBeenLastCalledWith({ compactPages: false, themePreset: "editorial" });
    expect(radio("Grid")).toBeChecked();
  });

  it("discards late responses and queued edits after switching accounts", async () => {
    vi.mocked(fetchUserPreferences).mockResolvedValueOnce(initial).mockResolvedValueOnce({
      ...initial, userId: "two", compactPages: false, themePreset: "default",
    });
    let finish!: (value: UserPreference) => void;
    vi.mocked(updateUserPreferences).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const { switchAccount } = openSettings();
    await waitForSave();
    fireEvent.click(modeButton("Dark"));
    fireEvent.click(radio("Grid"));
    switchAccount("two");
    await waitForSave();
    await act(async () => finish({ ...initial, themeMode: "dark" }));
    expect(updateUserPreferences).toHaveBeenCalledTimes(1);
    expect(radio("Grid")).toBeChecked();
    expect(modeButton("Light")).toHaveAttribute("aria-pressed", "true");
    switchAccount();
    expect(modeButton("Dark")).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps edits out of browser storage while the signed-in account is resolving", async () => {
    vi.mocked(fetchUserPreferences).mockResolvedValue(initial);
    const { switchAccount } = openSettings();
    await waitForSave();
    switchAccount(null);
    fireEvent.click(radio("Compact list"));
    expect(localStorage.setItem).not.toHaveBeenCalled();
    expect(updateUserPreferences).not.toHaveBeenCalled();
    expect(radio("Grid")).toBeChecked();
  });

  it("ignores a late initial read when an edit has already saved", async () => {
    let finish!: (value: UserPreference) => void;
    vi.mocked(fetchUserPreferences).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    vi.mocked(updateUserPreferences).mockResolvedValueOnce({ ...initial, compactPages: true });
    openSettings();
    fireEvent.click(radio("Compact list"));
    await waitForSave();
    await act(async () => finish({ ...initial, compactPages: false }));
    expect(radio("Compact list")).toBeChecked();
    expect(updateUserPreferences).toHaveBeenCalledTimes(1);
  });

  it("restores the last saved value and reports a failed write", async () => {
    vi.mocked(fetchUserPreferences).mockResolvedValue(initial);
    vi.mocked(updateUserPreferences).mockRejectedValue(new Error("offline"));
    openSettings();
    await waitForSave();
    fireEvent.click(radio("Grid"));
    await waitFor(() => expect(radio("Compact list")).toBeChecked());
    expect(useToastStore.getState()).toMatchObject({ open: true, severity: "error" });
  });
});
