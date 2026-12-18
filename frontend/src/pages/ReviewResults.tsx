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
import { useReviewSession } from "./useReviewSession";
import { RefineFinding } from "./RefineFinding";
import { createComment, type Document } from "../services/api";
import { reviewModeName, type ReviewMode } from "./reviewModes";
export type Page = Pick<Document, "id" | "title">;
type Edit = {
  kind?: "insertAfter" | "rewriteSection" | "restoreStructure" | "";
  id: number;
  before: string;
  after: string;
  accept?: boolean;
};
export interface Item {
  version?: number;
  accepted?: boolean[];
  dismissed?: number[];
  reviewMode?: ReviewMode;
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
    "idle" | "editing" | "sending" | "posted" | "error"
  >("idle");
  if (state === "posted") return <p>Posted to page comments.</p>;

  if (state === "idle")
    return (
      <div className="row">
        {!item.reference && (
          <button onClick={() => setState("editing")}>
            Draft page comment
          </button>
        )}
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
  reviewMode?: ReviewMode;
  phase: "running" | "finished" | "history";
  set: string;
  targets: Page[];
  failed: Record<string, string>;
  review: boolean;
  objective: string;
}
interface Props {
  onBusy?: (value: boolean) => void;
  batch: Batch;
  items: Item[];
  pending: Item[];
  busy: string;
  setItems: (items: Item[]) => void;
  apply: (versions: Map<string, number>) => void;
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
  setItems: commit,
  onBusy,
  apply,
  stop,
  close,
}: Props) {
  const session = useReviewSession(items, commit);
  const setItems = session.change;
  const locked = !!busy || !!session.refining;
  const waiting = locked || session.saving || !!session.error;
  useEffect(() => {
    onBusy?.(!!session.refining || session.saving || !!session.error);
  }, [onBusy, session.refining, session.saving, session.error]);
  function dismiss(p: Item, id: number, hide: boolean) {
    setItems(
      items.map((row) =>
        row !== p
          ? row
          : {
              ...p,
              dismissed: hide
                ? [...(p.dismissed ?? []), id]
                : p.dismissed?.filter((x) => x !== id),
              edits: p.edits.map((e) =>
                e.id === id ? { ...e, accept: false } : e,
              ),
            },
      ),
    );
  }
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
  const available = (p: Item) =>
    p.edits.filter((e) => !p.dismissed?.includes(e.id));
  const editCount = remaining.reduce((sum, p) => sum + available(p).length, 0);
  const additions = remaining.reduce(
    (count, p) =>
      count + available(p).filter((e) => e.kind === "insertAfter").length,
    0,
  );
  const readOnly = batch.reviewMode === "reviewOnly";
  const applied = items.length - remaining.length;
  const selected = pending.reduce(
    (sum, p) => sum + p.edits.filter((e) => e.accept).length,
    0,
  );
  const visible = (p: Item, id: number) =>
    !p.dismissed?.includes(id) &&
    (!severity ||
      p.findings.some((f) => f.id === id && f.severity === severity));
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
                  x === e ? { ...x, ...change } : x,
                ),
              },
        ),
      );
    }
    const insert = e.kind === "insertAfter";
    const rewrite = e.kind === "rewriteSection";
    const restore = e.kind === "restoreStructure";
    const action = insert
      ? "Accept addition after passage"
      : rewrite
        ? "Accept rewrite of section"
        : restore
          ? "Restore this page"
          : "Accept passage";
    return (
      <div className="passage-edit" key={e.id + "-" + (e.kind || "replace")}>
        {restore && (
          <p className="note">
            Restore the complete page to its checkpoint before this Change Set.
            The comparison shows supported text only. This also reverses other
            edits applied to this page in the same set.
          </p>
        )}
        <div className="diff">
          <div>
            <strong>
              {insert
                ? "Insert after this block"
                : rewrite
                  ? "Original section"
                  : restore
                    ? "Current text"
                    : "Original"}
            </strong>
            <p className="prose">{e.before}</p>
          </div>
          <label>
            <strong>
              {insert
                ? "New content"
                : rewrite
                  ? "Rewritten section"
                  : restore
                    ? "Restored text"
                    : "Proposed text"}
            </strong>
            <textarea
              readOnly={restore}
              disabled={locked}
              value={e.after}
              onChange={(ev) => edit({ after: ev.target.value, accept: false })}
            />
          </label>
        </div>
        {(insert || rewrite) && (
          <details className="content-preview">
            <summary
              aria-label={
                insert
                  ? "Preview formatting for new content"
                  : "Preview formatting for rewritten section"
              }
            >
              Preview formatting
            </summary>
            <p>
              Each line creates a paragraph. Start a heading with ## or ###
              followed by a space.
            </p>
            {e.after.split("\n").map((line, i) => {
              const text = line.trim();
              if (!text) return null;
              if (text.startsWith("## "))
                return <h3 key={i}>{text.slice(3)}</h3>;
              if (text.startsWith("### "))
                return <h4 key={i}>{text.slice(4)}</h4>;
              return (
                <div className="prose" key={i}>
                  {text}
                </div>
              );
            })}
          </details>
        )}
        <label className="row">
          <input
            type="checkbox"
            disabled={locked}
            checked={!!e.accept}
            onChange={(ev) => edit({ accept: ev.target.checked })}
          />
          {action}
          {!restore && " " + e.id}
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
          {batch.reviewMode && (
            <span className="finding-level">
              {reviewModeName(batch.reviewMode)}
            </span>
          )}
          <span className="push" />
          {busy ? (
            <button onClick={stop}>
              <Square size={13} /> Stop
            </button>
          ) : (
            <button
              disabled={!!session.refining || session.saving}
              onClick={close}
            >
              {session.error && "Discard unsaved decisions · "}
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
          {!readOnly && <span>· {count(editCount, "suggested edit")}</span>}
          {additions > 0 && (
            <span>including {count(additions, "addition")}</span>
          )}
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
      {session.error && (
        <div className="note row" role="alert">
          Unsaved changes. {session.error}{" "}
          <button onClick={() => session.flush()}>Retry saving</button>
        </div>
      )}
      {!running && (all.length > 0 || editCount > 0) && (
        <div className="results-controls stack">
          <div className="row">
            {review && (
              <span role="status" className="save-state">
                {session.saving
                  ? "Saving decisions…"
                  : session.error
                    ? "Unsaved"
                    : session.saved
                      ? "Saved to Change Sets"
                      : ""}
              </span>
            )}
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
                  disabled={locked || hidden}
                  onClick={() => selectEdits(true)}
                >
                  {severity ? "Select visible edits" : "Select all edits"}
                </button>
                <button
                  disabled={locked || !selected}
                  onClick={() => selectEdits(false)}
                >
                  Clear edits
                </button>
                <button
                  className="primary"
                  disabled={
                    waiting ||
                    !pending.length ||
                    hidden ||
                    pending.some((p) =>
                      p.edits.some((e) => e.accept && !e.after.trim()),
                    )
                  }
                  onClick={() => apply(session.versions.current)}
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
                  !readOnly && <span>{count(edits.length, "edit")}</span>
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
                <p>
                  {readOnly
                    ? "No issues found in supported passages."
                    : "No changes proposed in supported passages."}
                </p>
              )}
              {p.findings.map((f) => {
                const dismissed = p.dismissed?.includes(f.id);
                const proposals = edits.filter((x) => x.id === f.id);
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
                    {dismissed ? (
                      <div className="row">
                        <span>Dismissed</span>
                        <button
                          disabled={locked}
                          onClick={() => dismiss(p, f.id, false)}
                        >
                          Undo dismissal
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="prose reason">{f.reason}</div>
                        {proposals.length
                          ? proposals.map((e) => editField(p, e))
                          : f.passage && (
                              <blockquote className="prose">
                                {f.passage}
                              </blockquote>
                            )}
                        <div className="row finding-actions">
                          {!p.applied && !running && p.reviewMode && (
                            <RefineFinding
                              item={p}
                              id={f.id}
                              disabled={waiting}
                              question={f.severity === "question"}
                              working={
                                session.refining === p.documentId + "-" + f.id
                              }
                              submit={session.refine}
                            />
                          )}
                          <FindingActions item={p} reason={f.reason} />
                          {!p.applied && !running && (
                            <button
                              disabled={locked}
                              onClick={() => dismiss(p, f.id, true)}
                            >
                              Dismiss
                            </button>
                          )}
                        </div>
                      </>
                    )}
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
