import { useRef, useState, useEffect } from "react";
import { request } from "../services/api";
import type { Item } from "./ReviewResults";

export function restoreDecisions(p: Item): Item {
  return {
    ...p,
    edits: p.edits.map((e, i) => ({
      ...e,
      accept: !!p.accepted?.[i] && !p.dismissed?.includes(e.id),
    })),
  };
}

export function useReviewSession(
  items: Item[],
  commit: (rows: Item[]) => void,
) {
  const versions = useRef(new Map<string, number>());
  const queue = useRef(new Map<string, Item>());
  const writing = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [refining, setRefining] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!saving && !error) return;
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [saving, error]);

  async function submit(p: Item, passage?: number, feedback?: string) {
    const version = versions.current.get(p.documentId) ?? p.version;
    const updated: Item = await request("/api/maintenance/session", {
      method: "POST",
      keepalive: !passage && JSON.stringify(p.edits).length < 24000,
      body: JSON.stringify({
        documentId: p.documentId,
        set: p.set,
        version,
        passage,
        feedback,
        dismissed: p.dismissed,
        edits: passage
          ? undefined
          : p.edits.map(({ id, kind, after, accept }) => ({
              id,
              kind,
              after,
              accept,
            })),
      }),
    });
    if (updated.version !== Number(version) + 1)
      throw Error("Could not verify saved decisions.");
    versions.current.set(p.documentId, updated.version);
    return restoreDecisions(updated);
  }
  async function flush() {
    if (writing.current || !queue.current.size) return;
    writing.current = true;
    setSaving(true);
    setError("");
    try {
      while (queue.current.size) {
        const p = queue.current.values().next().value!;
        await submit(p);
        if (queue.current.get(p.documentId) === p)
          queue.current.delete(p.documentId);
      }
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save decisions.");
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }
  function change(rows: Item[]) {
    commit(rows);
    for (const p of rows) {
      if (
        !p.reviewMode ||
        p.applied ||
        p.version === undefined ||
        items.includes(p)
      )
        continue;
      queue.current.set(p.documentId, p);
    }
    void flush();
  }
  async function refine(p: Item, passage: number, feedback: string) {
    setRefining(p.documentId + "-" + passage);
    try {
      const updated = await submit(p, passage, feedback);
      commit(items.map((row) => (row === p ? updated : row)));
      setSaved(true);
    } finally {
      setRefining("");
    }
  }
  return { change, refine, refining, saving, error, saved, flush, versions };
}
