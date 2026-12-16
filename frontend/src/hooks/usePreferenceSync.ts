import { useLayoutEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { updateUserPreferences, type PreferenceChange, type UserPreference } from "../services/api";
import { browserPreferences, saveBrowserPreferences, useAppStore } from "../store/useAppStore";
import { useToastStore } from "../store/useToastStore";
import { useUserPreferences } from "./queries";

function applyPreferences(pref: UserPreference) {
  // Hydration must never send a write back to the account.
  useAppStore.setState({
    pinnedSpaces: pref.pinnedSpaces ?? [],
    themeMode: pref.themeMode,
    activeThemeId: pref.themePreset,
    compactPages: pref.compactPages,
    preferenceStatus: "saved",
  });
}

const defaults = { pinnedSpaces: [] as string[], themeMode: "dark", activeThemeId: "default", compactPages: false } as const;

// null means the account is still resolving. Only signed-out and mock sessions use undefined.
export function usePreferenceSync(userId?: string | null) {
  const client = useQueryClient();
  const { data, error, dataUpdatedAt } = useUserPreferences(userId ?? undefined);

  useLayoutEffect(() => {
    if (userId === undefined) return;
    const queryKey = ["userPreferences", userId];
    let active = true;
    let saving = false;
    let pending: PreferenceChange | undefined;

    // Serialize writes for this session and coalesce rapid changes while a PUT is in flight.
    async function savePreferences(change: PreferenceChange) {
      if (!active) return;
      if (!userId) {
        useAppStore.setState({ ...defaults, preferenceStatus: "error" });
        useToastStore.getState().showToast("Account unavailable. Try again after your account loads.", "warning");
        return;
      }
      pending = { ...pending, ...change };
      if (saving) return;
      saving = true;
      useAppStore.setState({ preferenceStatus: "saving" });
      while (pending && active) {
        const patch = pending;
        pending = undefined;
        try {
          const saved = await updateUserPreferences(patch);
          if (!active) return;
          if (saved.userId !== userId) throw new Error("Unexpected preference owner");
          // A slower initial or focus GET must not replace the PUT result.
          void client.cancelQueries({ queryKey });
          client.setQueryData(queryKey, saved);
          if (!pending) applyPreferences(saved);
        } catch {
          if (!active) return;
          useToastStore.getState().showToast("Could not save your settings. Please try again.", "error");
          if (!pending) {
            const previous = client.getQueryData<UserPreference>(queryKey);
            if (previous?.userId === userId) applyPreferences(previous);
            else useAppStore.setState(defaults);
            useAppStore.setState({ preferenceStatus: "error" });
            void client.invalidateQueries({ queryKey });
          }
        }
      }
      saving = false;
    }

    useAppStore.setState({ ...defaults, savePreferences, preferenceStatus: "loading" });
    return () => {
      active = false;
      useAppStore.setState({
        ...browserPreferences(), savePreferences: saveBrowserPreferences, preferenceStatus: "browser",
      });
    };
  }, [client, userId]);

  useLayoutEffect(() => {
    if (!userId || useAppStore.getState().preferenceStatus === "saving") return;
    if (data?.userId === userId) applyPreferences(data);
    if (error || (data && data.userId !== userId)) {
      useAppStore.setState({ preferenceStatus: "error" });
      useToastStore.getState().showToast("Could not load your settings. Refresh to try again.", "warning");
    }
  }, [userId, data, dataUpdatedAt, error]);
}
