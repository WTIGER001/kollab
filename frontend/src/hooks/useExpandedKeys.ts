import { useCallback, useEffect, useState } from "react";

// Callers key the tree by owner and scope so navigation cannot reuse another tree's state.
export function useExpandedKeys(storageKey: string) {
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    try {
      const ids = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      if (Array.isArray(ids))
        return new Set(ids.filter((id) => typeof id === "string"));
    } catch {
      /* Storage is optional. */
    }
    return new Set();
  });
  const change = useCallback((ids: string[], toggle = false) => {
    setExpanded((previous) => {
      if (!toggle && ids.every((id) => previous.has(id))) return previous;
      const next = new Set(previous);
      for (const id of ids) {
        if (toggle && next.has(id)) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify([...expanded]));
    } catch {
      /* Private browsing. */
    }
  }, [storageKey, expanded]);
  return { expanded, change };
}
