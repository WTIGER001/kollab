import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  createComment,
  fetchAllDocumentTags,
  fetchDocument,
  fetchDocuments,
  fetchRecentDocuments,
  fetchVersions,
  request,
  searchDocuments,
} from "../services/api";
import type { Document, DocumentVersion } from "../services/api";
import { useAllProjects } from "../hooks/queries";
import { useRemoteList } from "../hooks/useRemoteList";
import "./maintenance.css";

type Page = Pick<Document, "id" | "title">;
type Edit = { id: number; before: string; after: string; accept?: boolean };
interface Item {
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
interface Group {
  name: string;
  id: string;
  ids: string[];
  query: string;
  project: string;
  tag: string;
  before: string;
  profile: string;
  instructions: string;
}
interface Answer {
  answer: string;
  pages: number;
  passages: number;
  limited: boolean;
  sources: {
    id: number;
    title: string;
    documentId: string;
    teamId: string;
    projectId: string;
    publishedVersion: number;
    passage: { id: number; heading?: string; text: string };
  }[];
}
interface Props {
  onNavigate: (id: string, team: string, project: string | null) => void;
}
const tabs = {
  review: "Review",
  replace: "Find & replace",
  ask: "Ask Kollab",
  history: "Change Sets",
};
const tasks = [
  "Answer a question",
  "Compare documents",
  "Find contradictions",
  "Analyze change impact",
  "Find duplicate sections",
  "Suggest shared excerpts",
  "Identify missing requirements",
  "Assess a proposal",
  "Create a glossary",
  "Summarize decisions",
  "Draft a handover",
  "Draft a weekly brief",
  "Identify risks",
  "Extract action items",
  "Generate FAQs",
  "Suggest related pages",
  "Identify stale content",
  "Review terminology",
  "Plan a template upgrade",
];
const profiles = [
  "General documentation",
  "Technical procedures",
  "Architecture",
  "Product requirements",
  "Security and privacy",
  "Executive communication",
  "Customer documentation",
  "Copy editing",
  "Challenge assumptions",
  "Translation",
  "Terminology standards",
];
const post = (path: string, body: unknown, signal?: AbortSignal) =>
  request("/api/" + path, {
    method: "POST",
    body: JSON.stringify(body),
    signal,
  });
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
async function candidates(
  query: string,
  project: string,
  tag: string,
  before: string,
): Promise<Page[]> {
  const pages = query
    ? await searchDocuments(project, query, "keyword")
    : project
      ? await fetchDocuments(project)
      : await fetchRecentDocuments();
  const tags = tag ? await fetchAllDocumentTags() : {};
  return (pages || [])
    .filter(
      (p) =>
        !p.deletedAt &&
        (!before || p.updatedAt.slice(0, 10) < before) &&
        (!tag ||
          tags[p.id]?.some(
            (t) => t.name.toLowerCase() === tag.trim().toLowerCase(),
          )),
    )
    .map(({ id, title }) => ({ id, title }));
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
export default function MaintenancePage({ onNavigate }: Props) {
  const { view = "review" } = useParams();
  const [params] = useSearchParams();
  const cache = useQueryClient();
  const { data: projects = [] } = useAllProjects();
  const [project, setProject] = useState(params.get("project") || "");
  const [tag, setTag] = useState("");
  const [before, setBefore] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Page[]>([]);
  const pages = useRemoteList<Page>(
    JSON.stringify([query, project, tag, before]),
    () => candidates(query, project, tag, before),
    180,
  );
  const groups = useRemoteList<Group>("groups", () =>
    request("/api/maintenance/collections"),
  );
  const [name, setName] = useState("");
  const [dynamic, setDynamic] = useState(false);
  const [profile, setProfile] = useState(profiles[0]);
  const [instruction, setInstruction] = useState("");
  const [reference, setReference] = useState("");
  const [baseline, setBaseline] = useState("");
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [word, setWord] = useState(false);
  const [regex, setRegex] = useState(false);
  const [fold, setFold] = useState(false);
  const [task, setTask] = useState(tasks[0]);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<Answer>();
  const [items, setItems] = useState<Item[]>([]);
  const [history, setHistory] = useState<Item[]>([]);
  const [severity, setSeverity] = useState("");
  const [busy, setBusy] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const stop = useRef<AbortController | null>(null);
  const one = selected.length === 1 ? selected[0].id : "";
  const versions = useRemoteList<DocumentVersion>(one, () =>
    one ? fetchVersions(one) : Promise.resolve([]),
  );
  const initial = params.get("page");
  useEffect(() => {
    let active = true;
    if (initial)
      fetchDocument(initial)
        .then(({ id, title }) => {
          if (active) setSelected([{ id, title }]);
        })
        .catch(() => {
          if (active) setErrors(["Could not load that page."]);
        });
    return () => {
      active = false;
      stop.current?.abort();
    };
  }, [initial]);
  useEffect(() => {
    if (view !== "history") return;
    let active = true;
    request("/api/maintenance/history")
      .then((data) => {
        if (active) setHistory(data);
      })
      .catch((e) => {
        if (active) setErrors([message(e)]);
      });
    return () => {
      active = false;
    };
  }, [view]);
  function select(pages: Page[]) {
    setSelected(pages);
    setReference("");
    setBaseline("");
    setAnswer(undefined);
  }
  async function perform(
    label: string,
    action: (signal: AbortSignal) => Promise<void>,
  ) {
    if (stop.current) return;
    const ctl = new AbortController();
    stop.current = ctl;
    setErrors([]);
    setBusy(label);
    try {
      await action(ctl.signal);
    } catch (e) {
      setErrors([
        ctl.signal.aborted
          ? "Stopped. Check Change Sets for completed items."
          : message(e),
      ]);
    } finally {
      setBusy("");
      stop.current = null;
    }
  }
  async function choose(c: Group) {
    await perform("Opening collection", async () => {
      const loaded = c.ids?.length
        ? await Promise.all(
            c.ids.map((id) =>
              fetchDocument(id).then(({ id, title }) => ({ id, title })),
            ),
          )
        : await candidates(c.query, c.project, c.tag, c.before);
      select(loaded);
      setProject(c.project);
      setQuery(c.query);
      setTag(c.tag || "");
      setBefore(c.before || "");
      setProfile(c.profile || profiles[0]);
      setInstruction(c.instructions || "");
    });
  }
  function plan(targets: Page[], revert?: string) {
    void perform("Preparing preview", async (signal) => {
      setItems([]);
      setSeverity("");
      const set = crypto.randomUUID();
      for (const [index, page] of targets.entries()) {
        if (signal.aborted) break;
        setBusy("Previewing " + (index + 1) + " of " + targets.length);
        try {
          const item: Item = await post(
            "maintenance/preview",
            {
              set,
              documentId: page.id,
              mode: revert ? "revert" : view,
              revert,
              find,
              replace,
              word,
              regex,
              fold,
              instruction,
              profile,
              reference: reference === page.id ? "" : reference,
              baseline,
            },
            signal,
          );
          setItems((prev) => [...prev, item]);
        } catch (e) {
          setErrors((prev) => [...prev, page.title + " · " + message(e)]);
        }
      }
    });
  }
  function update(id: string, fn: (p: Item) => Item) {
    setItems((prev) => prev.map((p) => (p.documentId === id ? fn(p) : p)));
  }
  const pending = items.filter(
    (i) => !i.applied && i.edits.some((e) => e.accept),
  );
  function apply() {
    void perform("Applying selected edits", async (signal) => {
      for (const [index, item] of pending.entries()) {
        if (signal.aborted) break;
        setBusy("Applying " + (index + 1) + " of " + pending.length);
        try {
          await post(
            "maintenance/apply",
            {
              documentId: item.documentId,
              set: item.set,
              base: item.base,
              edits: item.edits.filter((e) => e.accept),
            },
            signal,
          );
          update(item.documentId, (p) => ({
            ...p,
            applied: true,
            error: undefined,
          }));
          setHistory((old) =>
            old.map((row) =>
              row.set === item.set && row.documentId === item.documentId
                ? { ...row, applied: true }
                : row,
            ),
          );
          void cache.invalidateQueries({ queryKey: ["documents"] });
          void cache.invalidateQueries({
            queryKey: ["document", item.documentId],
          });
        } catch (e) {
          update(item.documentId, (p) => ({ ...p, error: message(e) }));
        }
      }
    });
  }
  const review = view === "review";
  const ask = view === "ask";
  const targets = selected.filter((p) => !review || p.id !== reference);
  const entries = Object.entries(
    history.reduce<Record<string, Item[]>>((sets, item) => {
      (sets[item.set] ??= []).push(item);
      return sets;
    }, {}),
  );
  const diff = (
    <>
      {items.length > 0 && (
        <section aria-label="Change preview">
          <div className="row">
            <h2>Change preview</h2>
            <span>
              {items.length} pages · {items.filter((p) => p.applied).length}{" "}
              applied
            </span>
          </div>
          <p>
            {items[0].objective || "Review suggestions"} · Set{" "}
            {items[0].set.slice(0, 8)}
          </p>
          <div className="note">
            Applying edits changes live pages. Pages without an approved copy
            may change immediately for shared readers. Existing approvals stay
            in place.
          </div>
          <div className="row">
            <button
              disabled={!!busy}
              onClick={() =>
                setItems(
                  items.map((p) =>
                    p.applied
                      ? p
                      : {
                          ...p,
                          edits: p.edits.map((e) => ({ ...e, accept: true })),
                        },
                  ),
                )
              }
            >
              Select all edits
            </button>
            <button
              disabled={!!busy}
              onClick={() =>
                setItems(
                  items.map((p) => ({
                    ...p,
                    edits: p.edits.map((e) => ({ ...e, accept: false })),
                  })),
                )
              }
            >
              Clear edits
            </button>
            <button
              className="primary push"
              disabled={
                !!busy ||
                !pending.length ||
                pending.some((p) =>
                  p.edits.some((e) => e.accept && !e.after.trim()),
                )
              }
              onClick={apply}
            >
              Apply selected ({pending.length} pages)
            </button>
          </div>
          {items.some((p) => p.findings.length > 0) && (
            <label>
              Filter findings
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
              >
                <option value="">All severities</option>
                {["critical", "major", "warning", "suggestion", "question"].map(
                  (s) => (
                    <option key={s}>{s}</option>
                  ),
                )}
              </select>
            </label>
          )}
          {items.map((p) => (
            <article key={p.documentId}>
              <div className="row">
                <strong>{p.title}</strong>
                <span className="push">
                  {p.applied
                    ? "Applied"
                    : p.published
                      ? "Approved copy preserved"
                      : "No approved copy"}
                </span>
              </div>
              {p.error && (
                <div className="note" role="alert">
                  {p.error}
                </div>
              )}
              {!p.edits.length && !p.findings.length && (
                <p>No changes proposed in supported passages.</p>
              )}
              {p.findings
                .filter((f) => !severity || severity === f.severity)
                .map((f) => (
                  <div key={f.id} className="note">
                    <strong>
                      {f.severity} · passage {f.id}
                    </strong>
                    {f.passage && <p>{f.passage}</p>}
                    <div>{f.reason}</div>
                    <FindingActions
                      key={p.set + f.id}
                      item={p}
                      reason={f.reason}
                    />
                  </div>
                ))}
              {!p.applied &&
                p.edits.map((e) => {
                  function edit(change: Partial<Edit>) {
                    update(p.documentId, (row) => ({
                      ...row,
                      edits: row.edits.map((x) =>
                        x.id === e.id ? { ...x, ...change } : x,
                      ),
                    }));
                  }
                  return (
                    <div key={e.id}>
                      <label>
                        <input
                          type="checkbox"
                          disabled={!!busy}
                          checked={!!e.accept}
                          onChange={(ev) => edit({ accept: ev.target.checked })}
                        />{" "}
                        Accept passage {e.id}
                      </label>
                      <div className="diff">
                        <div>
                          Original<p className="prose">{e.before}</p>
                        </div>
                        <label>
                          Proposed text
                          <textarea
                            disabled={!!busy}
                            value={e.after}
                            onChange={(ev) =>
                              edit({ after: ev.target.value, accept: false })
                            }
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
            </article>
          ))}
          <button disabled={!!busy} onClick={() => setItems([])}>
            Close preview
          </button>
        </section>
      )}
    </>
  );
  return (
    <div className="maintenance">
      <main>
        <h1>AI &amp; page maintenance</h1>
        <p>
          Explore your sources, check a page or review a group of edits before
          applying them.
        </p>
        <nav aria-label="Maintenance tools">
          {Object.entries(tabs).map(([path, title]) => (
            <Link
              key={path}
              to={
                "/maintenance/" +
                path +
                (initial ? "?page=" + encodeURIComponent(initial) : "")
              }
              aria-current={view === path ? "page" : undefined}
              onClick={(e) => {
                if (busy) e.preventDefault();
                else {
                  setItems([]);
                  setErrors([]);
                  setAnswer(undefined);
                }
              }}
            >
              {title}
            </Link>
          ))}
        </nav>
        {busy && (
          <div className="row" role="status">
            {busy}… <button onClick={() => stop.current?.abort()}>Stop</button>
          </div>
        )}
        {errors.map((error, index) => (
          <div className="note" role="alert" key={index}>
            {error}
          </div>
        ))}
        {view === "history" ? (
          <div className="stack">
            {diff}
            <section>
              <h2>My Change Sets</h2>
              <p>
                Latest 100 page previews. Reopen unapplied items or prepare a
                new set to undo completed changes.
              </p>
              {!history.length && <p>No saved previews.</p>}
              {entries.map(([set, rows]) => {
                const list = rows || [];
                const applied = list.filter((p) => p.applied);
                return (
                  <article key={set}>
                    <strong>{list[0].objective || "Page review"}</strong>
                    <p>
                      {new Date(list[0].created).toLocaleString()} ·{" "}
                      {set.slice(0, 8)} · {applied.length} of {list.length}{" "}
                      applied
                    </p>
                    <div>{list.map((p) => p.title).join(" · ")}</div>
                    <div className="row">
                      <button
                        disabled={!!busy}
                        onClick={() => {
                          setItems(list);
                          setSeverity("");
                        }}
                      >
                        Open preview
                      </button>
                      {!!applied.length && (
                        <button
                          disabled={!!busy}
                          onClick={() =>
                            plan(
                              applied.map((p) => ({
                                id: p.documentId,
                                title: p.title,
                              })),
                              set,
                            )
                          }
                        >
                          Preview revert
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>
          </div>
        ) : (
          <div className="columns">
            <section>
              <div className="row">
                <h2>Pages · {selected.length}</h2>
                <button className="push" onClick={() => select([])}>
                  Clear
                </button>
              </div>
              <label>
                Search in
                <select
                  value={project}
                  onChange={(e) => {
                    setProject(e.target.value);
                    select([]);
                  }}
                >
                  <option value="">All spaces</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <input
                aria-label="Find pages"
                placeholder="Find pages by keyword"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <details>
                <summary>Filter listed pages</summary>
                <label>
                  Tag
                  <input value={tag} onChange={(e) => setTag(e.target.value)} />
                </label>
                <label>
                  Last updated before
                  <input
                    type="date"
                    value={before}
                    onChange={(e) => setBefore(e.target.value)}
                  />
                </label>
                <p>
                  Filters apply to this list. Previously selected pages stay in
                  the set until you remove them.
                </p>
              </details>
              {pages.loading ? (
                <p>Loading pages…</p>
              ) : pages.failure ? (
                <button onClick={pages.retry}>Retry loading pages</button>
              ) : (
                <>
                  <p>
                    {query
                      ? "Matching pages"
                      : project
                        ? "Project pages"
                        : "Recent pages"}
                  </p>
                  <div className="list">
                    {pages.items.map((p) => (
                      <label key={p.id}>
                        <input
                          type="checkbox"
                          checked={selected.some((s) => s.id === p.id)}
                          onChange={(e) =>
                            select(
                              e.target.checked
                                ? [...selected, p]
                                : selected.filter((s) => s.id !== p.id),
                            )
                          }
                        />
                        {p.title}
                      </label>
                    ))}
                  </div>
                  <button
                    disabled={!pages.items.length}
                    onClick={() =>
                      select([
                        ...new Map(
                          [...selected, ...pages.items].map((p) => [p.id, p]),
                        ).values(),
                      ])
                    }
                  >
                    Select listed pages
                  </button>
                </>
              )}
              {!!selected.length && (
                <details>
                  <summary>Selected pages ({selected.length})</summary>
                  {selected.map((p) => (
                    <div key={p.id}>
                      {p.title}{" "}
                      <button
                        aria-label={"Remove " + p.title}
                        onClick={() =>
                          select(selected.filter((s) => s.id !== p.id))
                        }
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </details>
              )}
              <h2>My collections</h2>
              {groups.failure && (
                <button onClick={groups.retry}>Retry collections</button>
              )}
              {groups.items.map((c) => (
                <div className="row" key={c.id}>
                  <button disabled={!!busy} onClick={() => choose(c)}>
                    {c.name} · {c.ids?.length || "dynamic"}
                  </button>
                  <button
                    className="push"
                    aria-label={"Delete collection " + c.name}
                    onClick={() =>
                      perform("Removing collection", async () => {
                        await request("/api/maintenance/collections/" + c.id, {
                          method: "DELETE",
                        });
                        groups.retry();
                      })
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
              <details>
                <summary>Save a collection</summary>
                <div className="stack">
                  <label>
                    Name
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={dynamic}
                      onChange={(e) => setDynamic(e.target.checked)}
                    />{" "}
                    Re-run this search or project filter
                  </label>
                  <p>
                    The review profile and instructions are saved with your
                    collection.
                  </p>
                  <button
                    disabled={
                      !!busy ||
                      !name.trim() ||
                      (dynamic ? !query && !project : !selected.length)
                    }
                    onClick={() =>
                      perform("Saving", async () => {
                        await post("maintenance/collections", {
                          name,
                          tag,
                          before,
                          ids: dynamic ? [] : selected.map((p) => p.id),
                          query: dynamic ? query : "",
                          project,
                          profile,
                          instructions: instruction,
                        });
                        setName("");
                        groups.retry();
                      })
                    }
                  >
                    Save collection
                  </button>
                </div>
              </details>
            </section>
            <div className="stack">
              <section>
                {ask ? (
                  <>
                    <h2>
                      {one
                        ? "Ask this page"
                        : selected.length
                          ? "Ask selected pages"
                          : project
                            ? "Ask this project"
                            : "Ask Kollab"}
                    </h2>
                    <p>
                      Ask about selected pages or leave the list empty to search
                      by keywords. Check the cited passages before relying on an
                      answer.
                    </p>
                    <select
                      aria-label="Task"
                      value={task}
                      onChange={(e) => setTask(e.target.value)}
                    >
                      {tasks.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                    <textarea
                      aria-label="Question"
                      placeholder="What changed in our deployment requirements?"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                    />
                    <button
                      className="primary"
                      disabled={
                        !!busy || !question.trim() || selected.length > 20
                      }
                      onClick={() =>
                        perform("Reading sources", async (signal) => {
                          setAnswer(undefined);
                          setAnswer(
                            await post(
                              "ai/answers",
                              {
                                ids: selected.map((p) => p.id),
                                project: selected.length ? "" : project,
                                task,
                                question,
                              },
                              signal,
                            ),
                          );
                        })
                      }
                    >
                      Ask with sources
                    </button>
                    {answer && (
                      <>
                        <div className="prose">{answer.answer}</div>
                        <p>
                          {answer.pages} pages · {answer.passages} passages
                          sampled{answer.limited ? " · context limited" : ""}
                        </p>
                        {answer.sources.map((s) => (
                          <article key={s.id}>
                            <button
                              onClick={() =>
                                onNavigate(
                                  s.documentId,
                                  s.teamId,
                                  s.projectId || null,
                                )
                              }
                            >
                              [{s.id}] {s.title}
                            </button>
                            <p>
                              {s.publishedVersion
                                ? "Approved version " + s.publishedVersion
                                : "Live page"}{" "}
                              · {s.passage.heading || "Passage " + s.passage.id}
                            </p>
                            <div>{s.passage.text}</div>
                          </article>
                        ))}
                      </>
                    )}
                  </>
                ) : (
                  <>
                    {review ? (
                      <>
                        <h2>Review with AI</h2>
                        <label>
                          Reviewer
                          <select
                            value={profile}
                            onChange={(e) => setProfile(e.target.value)}
                          >
                            {profiles.map((p) => (
                              <option key={p}>{p}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Compare against
                          <select
                            value={baseline}
                            onChange={(e) => setBaseline(e.target.value)}
                          >
                            <option value="">Full page review</option>
                            <option value="approved">
                              Changes since last approval
                            </option>
                            {versions.items
                              .filter((v) => v.versionNumber > 0)
                              .map((v) => (
                                <option value={v.id} key={v.id}>
                                  Version {v.versionNumber} · {v.changeSummary}
                                </option>
                              ))}
                          </select>
                        </label>
                        {selected.length > 1 && (
                          <label>
                            Approved reference (excluded from edits)
                            <select
                              value={reference}
                              onChange={(e) => setReference(e.target.value)}
                            >
                              <option value="">None</option>
                              {selected.map((p) => (
                                <option value={p.id} key={p.id}>
                                  {p.title}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        <label>
                          Review instructions
                          <textarea
                            value={instruction}
                            placeholder="Check prerequisites. Preserve historical notes and flag anything you cannot verify."
                            onChange={(e) => setInstruction(e.target.value)}
                          />
                        </label>
                        <p>
                          Up to 10 targets per run. Each target sends one
                          request to the configured provider. Check that any
                          reference text is suitable for all target readers.
                        </p>
                      </>
                    ) : (
                      <>
                        <h2>Find &amp; replace</h2>
                        <div className="diff">
                          <label>
                            Find
                            <input
                              value={find}
                              onChange={(e) => setFind(e.target.value)}
                            />
                          </label>
                          <label>
                            Replace with
                            <input
                              value={replace}
                              onChange={(e) => setReplace(e.target.value)}
                            />
                          </label>
                        </div>
                        <div className="row">
                          <label>
                            <input
                              type="checkbox"
                              checked={word}
                              onChange={(e) => setWord(e.target.checked)}
                            />{" "}
                            Whole words
                          </label>
                          <label>
                            <input
                              type="checkbox"
                              checked={fold}
                              onChange={(e) => setFold(e.target.checked)}
                            />{" "}
                            Ignore case
                          </label>
                          <label>
                            <input
                              type="checkbox"
                              checked={regex}
                              onChange={(e) => setRegex(e.target.checked)}
                            />{" "}
                            Regular expression
                          </label>
                        </div>
                        <p>
                          Runs without AI. Replacement text is literal. Empty
                          text nodes are skipped.
                        </p>
                      </>
                    )}
                    <p>
                      Only editable text passages are checked. Links, comment
                      marks, code and embedded blocks are skipped.
                    </p>
                    <button
                      className="primary"
                      disabled={
                        !!busy ||
                        !targets.length ||
                        (review ? targets.length > 10 : !find)
                      }
                      onClick={() => plan(targets)}
                    >
                      {review ? "Review" : "Preview changes to"}{" "}
                      {targets.length} {targets.length === 1 ? "page" : "pages"}
                    </button>
                  </>
                )}
              </section>
              {diff}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
