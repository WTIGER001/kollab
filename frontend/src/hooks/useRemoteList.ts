import { useEffect, useEffectEvent, useState } from "react";

// Keep the last successful list for this view only. A superseded request
// cannot update the next view, even if it resolves after the next request.
export function useRemoteList<T>(key: string, fetchList: () => Promise<T[]>, delay = 0) {
  const [snapshot, setSnapshot] = useState<{ key: string; items: T[] }>();
  const [attempt, retry] = useState(0);
  const [completed, setCompleted] = useState<{ key: string; attempt: number; failed: boolean }>();
  const load = useEffectEvent(fetchList);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const items = await load();
        if (!active) return;
        setSnapshot({ key, items: items || [] });
        setCompleted({ key, attempt, failed: false });
      } catch {
        if (active) setCompleted({ key, attempt, failed: true });
      }
    }, delay);
    return () => { active = false; clearTimeout(timer); };
  }, [key, attempt, delay]);
  const loading = completed?.key !== key || completed.attempt !== attempt;
  const failure = !loading && completed.failed;
  const items = snapshot?.key === key ? snapshot.items : [];
  return { items, loading, failure, retry: () => retry(n => n + 1),
    update: (fn: (items: T[]) => T[]) => setSnapshot(old => old?.key === key ? { key, items: fn(old.items) } : old) };
}
