import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  Circle,
  CircleAlert,
  LoaderCircle,
  Square,
  ArrowLeft,
} from "lucide-react";
import { createComment, type Document } from "../services/api";
export type Page = Pick<Document, "id" | "title">;
type Edit = { id: number; before: string; after: string; accept?: boolean };
export interface Item {
  documentId: string;
  title: string;
  set: string;
  base: string;
  objective: string;
  reference?: string;
  created: string;
  findings: {
    id: number;
    severity: string;
    reason: string;
    passage?: string;
  }[];
  edits: Edit[];
  published: boolean;
  applied: boolean;
  error?: string;
}
function FindingActions({ item, reason }: { item: Item; reason: string }) {
  const [draft, setDraft] = useState(reason);
  const [state, setState] = useState<
    "idle" | "editing" | "sending" | "posted" | "dismissed" | "error"
  >("idle");
  if (state === "posted") return <p>Posted to page comments.</p>;
  if (state === "dismissed")
    return <button onClick={() => setState("idle")}>Undo dismissal</button>;
  if (state === "idle")
    return (
      <div className="row">
        {!item.reference && (
          <button onClick={() => setState("editing")}>
            Draft page comment
          </button>
        )}
        <button onClick={() => setState("dismissed")}>Dismiss for now</button>
      </div>
    );
  return (
    <>
      <textarea
        aria-label="Comment draft"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      {state === "error" && <p role="alert">Could not post this comment.</p>}
      <button
        disabled={!draft.trim() || state === "sending"}
        onClick={async () => {
          setState("sending");
          try {
            await createComment(item.documentId, null, draft);
            setState("posted");
          } catch {
            setState("error");
          }
        }}
      >
        Post comment
      </button>
      <button disabled={state === "sending"} onClick={() => setState("idle")}>
        Cancel
      </button>
    </>
  );
}
export interface Batch {
  phase: "running" | "finished" | "history";
  set: string;
  targets: Page[];
  failed: Record<string, string>;
  review: boolean;
  objective: string;
}
interface Props {
  batch: Batch;
  items: Item[];
  pending: Item[];
  busy: string;
  setItems: (items: Item[]) => void;
  apply: () => void;
  stop: () => void;
  close: () => void;
}
function count(n: number, label: string) {
  return n + " " + label + (n === 1 ? "" : "s");
}
function Elapsed() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(
      () => setSeconds(Math.floor((Date.now() - started) / 1000)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, []);
  return (
    <span className="elapsed">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} elapsed
    </span>
  );
}
export function ReviewResults({
  batch,
  items,
  pending,
  busy,
  setItems,
  apply,
  stop,
  close,
}: Props) {
  const [severity, setSeverity] = useState("");
  const top = useRef<HTMLHeadingElement>(null);
  const { targets, failed, review } = batch;
  const pages = new Map(items.map((p) => [p.documentId, p]));
  const errors = Object.keys(failed).length;
  const processed = items.length + errors;
  const running = batch.phase === "running";
  const current = running ? targets[processed] : undefined;
  const stopped = !running && processed < targets.length;
  const all = items.flatMap((p) => p.findings);
  const remaining = items.filter((p) => !p.applied);
  const editCount = remaining.reduce((sum, p) => sum + p.edits.length, 0);
  const applied = items.length - remaining.length;
  const selected = pending.reduce(
    (sum, p) => sum + p.edits.filter((e) => e.accept).length,
    0,
  );
  const visible = (p: Item, id: number) =>
    !severity || p.findings.some((f) => f.id === id && f.severity === severity);
  const hidden = pending.some((p) =>
    p.edits.some((e) => e.accept && !visible(p, e.id)),
  );
  const first =
    items.find(
      (p) =>
        p.findings.some((f) => !severity || f.severity === severity) ||
        (!p.applied && p.edits.some((e) => visible(p, e.id))),
    ) || items[0];
  const name = review ? "Review" : "Preview";
  const title =
    batch.phase === "history"
      ? "Saved preview"
      : running
        ? name + " in progress"
        : stopped
          ? name + " stopped"
          : errors
            ? name + " finished with errors"
            : review
              ? "Review complete"
              : "Change preview";
  useEffect(() => {
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView?.({ block: "start" });
  }, []);
  function selectEdits(accept: boolean) {
    setItems(
      items.map((p) =>
        p.applied
          ? p
          : {
              ...p,
              edits: p.edits.map((e) => ({
                ...e,
                accept: accept && visible(p, e.id),
              })),
            },
      ),
    );
  }
  function editField(p: Item, e: Edit) {
    function edit(change: Partial<Edit>) {
      setItems(
        items.map((row) =>
          row !== p
            ? row
            : {
                ...row,
                edits: row.edits.map((x) =>
                  x.id === e.id ? { ...x, ...change } : x,
                ),
              },
        ),
      );
    }
    return (
      <div className="passage-edit" key={e.id}>
        <div className="diff">
          <div>
            <strong>Original</strong>
            <p className="prose">{e.before}</p>
          </div>
          <label>
            <strong>Proposed text</strong>
            <textarea
              disabled={!!busy}
              value={e.after}
              onChange={(ev) => edit({ after: ev.target.value, accept: false })}
            />
          </label>
        </div>
        <label className="row">
          <input
            type="checkbox"
            disabled={!!busy}
            checked={!!e.accept}
            onChange={(ev) => edit({ accept: ev.target.checked })}
          />
          Accept passage {e.id}
        </label>
      </div>
    );
  }
  return (
    <div className="review-results stack">
      <section aria-label="Progress">
        <div className="row">
          <h2 tabIndex={-1} ref={top}>
            {title}
          </h2>
          <span className="push" />
          {busy ? (
            <button onClick={stop}>
              <Square size={13} /> Stop
            </button>
          ) : (
            <button onClick={close}>
              <ArrowLeft size={16} />{" "}
              {batch.phase === "history"
                ? "Back to Change Sets"
                : review
                  ? "Back to setup"
                  : "Close preview"}
            </button>
          )}
        </div>
        <div className="row progress-numbers">
          <strong>
            {processed} of {count(targets.length, "page")} processed
          </strong>
          {errors > 0 && <span>{errors} failed</span>}
          {stopped && <span>{targets.length - processed} unfinished</span>}
          {running && <Elapsed />}
        </div>
        <progress
          aria-label="Pages processed"
          value={processed}
          max={targets.length}
        />
        <div className="row" role="status">
          {busy && (
            <LoaderCircle className="working" size={18} aria-hidden="true" />
          )}
          {current ? (
            <strong>
              {review ? "Reviewing" : "Previewing"} {current.title} · Page{" "}
              {processed + 1} of {targets.length}
            </strong>
          ) : (
            busy || (
              <strong>
                {count(items.length, "page")}{" "}
                {review ? "reviewed" : "previewed"}
              </strong>
            )
          )}
          {review && <span>· {count(all.length, "finding")}</span>}
          <span>· {count(editCount, "suggested edit")}</span>
          {applied > 0 && <span>· {count(applied, "page")} updated</span>}
        </div>
        {batch.objective &&
          (batch.objective.length > 180 ? (
            <details>
              <summary>Instructions</summary>
              <p className="prose">{batch.objective}</p>
            </details>
          ) : (
            <p className="prose">{batch.objective}</p>
          ))}
      </section>
      {!running && (all.length > 0 || editCount > 0) && (
        <div className="results-controls stack">
          <div className="row">
            {all.length > 0 && (
              <select
                aria-label="Filter findings"
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
              >
                <option value="">All severities ({all.length})</option>
                {["critical", "major", "warning", "suggestion", "question"].map(
                  (s) => {
                    const n = all.filter((f) => f.severity === s).length;
                    return (
                      n > 0 && (
                        <option value={s} key={s}>
                          {s[0].toUpperCase() + s.slice(1)} ({n})
                        </option>
                      )
                    );
                  },
                )}
              </select>
            )}
            {editCount > 0 && (
              <>
                <button
                  className="push"
                  disabled={!!busy || hidden}
                  onClick={() => selectEdits(true)}
                >
                  {severity ? "Select visible edits" : "Select all edits"}
                </button>
                <button
                  disabled={!!busy || !selected}
                  onClick={() => selectEdits(false)}
                >
                  Clear edits
                </button>
                <button
                  className="primary"
                  disabled={
                    !!busy ||
                    !pending.length ||
                    hidden ||
                    pending.some((p) =>
                      p.edits.some((e) => e.accept && !e.after.trim()),
                    )
                  }
                  onClick={apply}
                >
                  Apply selected ({count(pending.length, "page")})
                </button>
              </>
            )}
          </div>
          {hidden ? (
            <p role="alert">
              Some selected edits are hidden. Show all severities or clear edits
              before applying.
            </p>
          ) : (
            selected > 0 && (
              <p>
                {count(selected, "edit")} selected. Applying changes updates
                live pages. Shared readers may see changes immediately on pages
                without an approved copy. Existing approvals stay in place.
              </p>
            )
          )}
        </div>
      )}
      {targets.map((page) => {
        const p = pages.get(page.id);
        if (!p) {
          const active = current?.id === page.id;
          const Icon = failed[page.id]
            ? CircleAlert
            : active
              ? LoaderCircle
              : Circle;
          return (
            <article key={page.id} className="queue-page">
              <div className="row">
                <Icon
                  className={active ? "working" : ""}
                  size={17}
                  aria-hidden="true"
                />
                <strong>{page.title}</strong>
                <span className="push">
                  {failed[page.id]
                    ? "Failed"
                    : active
                      ? review
                        ? "Reviewing"
                        : "Previewing"
                      : stopped
                        ? "Unfinished"
                        : "Queued"}
                </span>
              </div>
              {failed[page.id] && <p role="alert">{failed[page.id]}</p>}
            </article>
          );
        }
        const findings = p.findings.filter(
          (f) => !severity || severity === f.severity,
        );
        if (severity && !findings.length) return null;
        const edits = p.applied ? [] : p.edits.filter((e) => visible(p, e.id));
        const accepted = edits.filter((e) => e.accept).length;
        return (
          <details
            key={page.id}
            className="result-page"
            open={!running && (p === first || !!p.error)}
          >
            <summary>
              <ChevronDown
                className="disclosure"
                size={18}
                aria-hidden="true"
              />
              <CheckCircle2 size={17} aria-hidden="true" />
              <strong>{p.title}</strong>
              <span className="row page-stats">
                {review && <span>{count(findings.length, "finding")}</span>}
                {p.applied ? (
                  <span>Applied</span>
                ) : (
                  <span>{count(edits.length, "edit")}</span>
                )}
                {accepted > 0 && <strong>{accepted} selected</strong>}
                {p.error && <strong>Check changes</strong>}
              </span>
            </summary>
            <div className="result-body">
              <p>
                {p.published ? "Approved copy preserved" : "No approved copy"}
              </p>
              {p.error && (
                <div className="note" role="alert">
                  {p.error}
                </div>
              )}
              {!p.applied && !p.edits.length && !p.findings.length && (
                <p>No changes proposed in supported passages.</p>
              )}
              {p.findings.map((f) => {
                const e = edits.find((x) => x.id === f.id);
                return (
                  <div
                    className="finding"
                    key={f.id}
                    hidden={!!severity && f.severity !== severity}
                  >
                    <div className="row">
                      <span className="finding-level" data-level={f.severity}>
                        {f.severity}
                      </span>
                      <span>Passage {f.id}</span>
                    </div>
                    <div className="prose reason">{f.reason}</div>
                    {e
                      ? editField(p, e)
                      : f.passage && (
                          <blockquote className="prose">{f.passage}</blockquote>
                        )}
                    <div className="row finding-actions">
                      <FindingActions item={p} reason={f.reason} />
                    </div>
                  </div>
                );
              })}
              {edits
                .filter((e) => !p.findings.some((f) => f.id === e.id))
                .map((e) => editField(p, e))}
            </div>
          </details>
        );
      })}
      <p className="set-id">Change Set · {batch.set.slice(0, 8)}</p>
    </div>
  );
}
