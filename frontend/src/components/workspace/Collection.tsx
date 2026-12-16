import { useState, useEffect } from "react";
import workshop from "./workshop.json";
import { Calendar } from "react-big-calendar";
import { parseISO } from "date-fns";
import { localizer } from "./calendar";
import { request } from "../../services/api";
import { download, exportCSV } from "./download";
import "./workspace.css";
type Field = {
  default?: string;
  id: string;
  label: string;
  kind: string;
  choices?: string[];
  required?: boolean;
  private?: boolean;
  when?: string;
  equals?: string;
};
type Rule = {
  trigger: string;
  status: string;
  field: string;
  equals: string;
  afterHours: number;
};
type Schema = {
  participants?: string[];
  readers?: string[];
  reviewers?: string[];
  kind: string;
  title: string;
  fields: Field[];
  maximum: number;
  capacity: number;
  version: number;
  results: boolean;
  resultsAfterClose?: boolean;
  anonymous: boolean;
  repeat: boolean;
  closing: string;
  rules?: Rule[];
};
type Values = Record<string, string[]>;
type Entry = {
  mine?: boolean;
  id: string;
  revision: number;
  version?: number;
  owner?: string;
  status: string;
  values: Values;
};
type Target = { id: string; revision: number; before: string; after: string };
type View = {
  history?: Schema[];
  eligible?: boolean;
  reviewer?: boolean;
  archived?: boolean;
  manager: boolean;
  submitted: boolean;
  closed: boolean;
  total: number;
  schema: Schema;
  records: Entry[];
  counts?: Record<string, Record<string, number>>;
  preview?: Target[];
  changes?: {
    recordId: string;
    before: string;
    after: string;
    actor: string;
    at: number;
  }[];
};
type Command = {
  history?: Schema[];
  records?: Entry[];
  targets?: Target[];
  operation: string;
  schema?: Schema;
  values?: Values;
  id?: string;
  revision?: number;
  status?: string;
};
const statuses = ["pending", "review", "approved", "rejected"];
const choices = ["choice", "multiple"];
function question(poll = false): Field {
  return {
    id: crypto.randomUUID(),
    kind: poll ? "multiple" : "text",
    label: poll ? "Your vote" : "",
    choices: poll ? ["Yes", "No"] : undefined,
    required: true,
  };
}
function initial(kind: string, example = false): Schema {
  return {
    kind,
    title:
      kind === "form"
        ? "Request form"
        : kind === "survey"
          ? "Survey"
          : "Team poll",
    fields: [question(kind === "poll")],
    version: 0,
    maximum: 1,
    capacity: 0,
    anonymous: false,
    results: kind === "poll",
    closing: "",
    repeat: kind === "form",
    ...(example && (kind === "poll" || kind === "survey" || kind === "form")
      ? workshop[kind]
      : {}),
  };
}

function Designer({
  base,
  save,
  disabled,
}: {
  base: Schema;
  save: (schema: Schema) => void;
  disabled: boolean;
}) {
  const [schema, setSchema] = useState(base);
  const patch = (data: Partial<Schema>) => setSchema({ ...schema, ...data });
  const poll = schema.kind === "poll";
  const ruleList = schema.rules ?? [];
  return (
    <fieldset disabled={disabled}>
      <legend>Collection settings</legend>
      <label>
        Title
        <input
          value={schema.title}
          onChange={(e) => patch({ title: e.target.value })}
        />
      </label>
      {schema.fields.map((field, i) => {
        const update = (data: Partial<Field>) =>
          patch({
            fields: schema.fields.map((item, j) =>
              j === i ? { ...item, ...data } : item,
            ),
          });
        return (
          <fieldset key={field.id}>
            <legend>{poll ? "Ballot" : "Question " + (i + 1)}</legend>
            <div className="controls">
              <label>
                Question
                <input
                  value={field.label}
                  onChange={(e) => update({ label: e.target.value })}
                />
              </label>
              {!poll && (
                <>
                  <label>
                    Type
                    <select
                      value={field.kind}
                      onChange={(e) =>
                        update({
                          kind: e.target.value,
                          default: "",
                          required:
                            e.target.value === "related"
                              ? false
                              : field.required,
                        })
                      }
                    >
                      {[
                        "text",
                        "number",
                        "date",
                        "person",
                        "url",
                        "choice",
                        "multiple",
                        "rating",
                        ...(schema.kind === "form" && schema.repeat
                          ? ["related"]
                          : []),
                      ].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      disabled={field.kind === "related"}
                      checked={!!field.required}
                      onChange={(e) => update({ required: e.target.checked })}
                    />
                    Required
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={!!field.private}
                      onChange={(e) => update({ private: e.target.checked })}
                    />
                    Hide from reviewers and choice totals
                  </label>
                </>
              )}
              {schema.kind === "form" &&
                field.kind !== "multiple" &&
                field.kind !== "related" && (
                  <label>
                    Default answer
                    <input
                      value={field.default ?? ""}
                      onChange={(e) => update({ default: e.target.value })}
                    />
                  </label>
                )}
              {choices.includes(field.kind) && (
                <label>
                  One option per line
                  <textarea
                    rows={3}
                    value={field.choices?.join("\n") ?? ""}
                    onChange={(e) =>
                      update({ choices: e.target.value.split("\n") })
                    }
                  />
                </label>
              )}
              {i > 0 && (
                <>
                  <label>
                    Show when
                    <select
                      value={field.when ?? ""}
                      onChange={(e) => update({ when: e.target.value })}
                    >
                      <option value="">Always</option>
                      {schema.fields.slice(0, i).map((f) => (
                        <option value={f.id} key={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {field.when && (
                    <label>
                      Equals
                      <input
                        value={field.equals ?? ""}
                        onChange={(e) => update({ equals: e.target.value })}
                      />
                    </label>
                  )}
                  <button
                    onClick={() =>
                      patch({
                        fields: schema.fields.filter((f) => f.id !== field.id),
                      })
                    }
                  >
                    Remove question
                  </button>
                </>
              )}
            </div>
          </fieldset>
        );
      })}
      <div className="controls">
        {poll ? (
          <>
            {(["maximum", "capacity"] as const).map((k, i) => (
              <label key={k}>
                {i ? "Votes per option" : "Votes per person"}
                <input
                  type="number"
                  min={0}
                  value={schema[k]}
                  onChange={(e) => patch({ [k]: Number(e.target.value) })}
                />
              </label>
            ))}
            <small>Zero means unlimited</small>
          </>
        ) : (
          <>
            <button
              onClick={() => patch({ fields: [...schema.fields, question()] })}
            >
              Add question
            </button>
            {schema.kind === "survey" && (
              <button
                onClick={() =>
                  patch({
                    fields: [
                      ...schema.fields,
                      { ...question(), kind: "rating" },
                      { ...question(), kind: "rating" },
                    ],
                  })
                }
              >
                Add rating matrix
              </button>
            )}
            <label>
              <input
                type="checkbox"
                disabled={schema.fields.some((f) => f.kind === "related")}
                checked={schema.repeat}
                onChange={(e) => patch({ repeat: e.target.checked })}
              />
              Allow multiple responses
            </label>
          </>
        )}
        <label>
          Closes (UTC)
          <input
            type="datetime-local"
            value={schema.closing?.slice(0, 16) ?? ""}
            onChange={(e) =>
              patch({ closing: e.target.value ? e.target.value + ":00Z" : "" })
            }
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={schema.results}
            onChange={(e) => patch({ results: e.target.checked })}
          />
          Show choice totals to readers
        </label>
        {schema.kind !== "form" && (
          <label>
            <input
              type="checkbox"
              checked={!!schema.resultsAfterClose}
              onChange={(e) => patch({ resultsAfterClose: e.target.checked })}
            />
            Wait until closing to show totals to readers. Managers always see
            results.
          </label>
        )}
        {schema.kind !== "form" && (
          <label>
            <input
              type="checkbox"
              disabled={base.version > 0}
              checked={schema.anonymous}
              onChange={(e) => patch({ anonymous: e.target.checked })}
            />
            Omit names from responses
          </label>
        )}
      </div>
      <details>
        <summary>Voting and response permissions</summary>
        <p>
          Enter Kollab user IDs separated by commas. Everyone still needs page
          access. Page editors manage all responses.
        </p>
        <div className="controls">
          {(["participants", "readers", "reviewers"] as const).map(
            (k) =>
              (k !== "reviewers" || schema.kind === "form") && (
                <label key={k}>
                  {k === "participants"
                    ? "Allowed participants (blank allows all readers)"
                    : k === "readers"
                      ? "Additional readers of choice totals"
                      : "Reviewers (can change status and see non-private answers)"}
                  <input
                    defaultValue={schema[k]?.join(", ")}
                    onChange={(e) =>
                      patch({
                        [k]: e.target.value
                          .split(",")
                          .map((v) => v.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                </label>
              ),
          )}
        </div>
      </details>
      {schema.anonymous && (
        <p>
          Eligibility is tracked separately from the answers. Administrators may
          still infer identity. Do not use for confidential anonymous ballots.
        </p>
      )}
      {schema.kind === "form" && (
        <details>
          <summary>Approval rules ({ruleList.length})</summary>
          <small>
            The first matching rule sets the status. Time rules run every minute
            and when the form opens. Choose a status other than pending for time
            rules.
          </small>
          {ruleList.map((rule, i) => {
            const update = (patchRule: Partial<Rule>) =>
              patch({
                rules: ruleList.map((r, j) =>
                  i === j ? { ...r, ...patchRule } : r,
                ),
              });
            return (
              <div className="controls" key={i}>
                <label>
                  Trigger
                  <select
                    value={rule.trigger}
                    onChange={(e) => update({ trigger: e.target.value })}
                  >
                    <option value="submit">Submission</option>
                    <option value="elapsed">Pending for</option>
                    <option value="manual">Manual run</option>
                  </select>
                </label>
                {rule.trigger === "elapsed" && (
                  <label>
                    Hours
                    <input
                      type="number"
                      min={0}
                      value={rule.afterHours}
                      onChange={(e) =>
                        update({ afterHours: Number(e.target.value) })
                      }
                    />
                  </label>
                )}
                <label>
                  Match
                  <select
                    value={rule.field}
                    onChange={(e) => update({ field: e.target.value })}
                  >
                    <option value="">All records</option>
                    {schema.fields.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>
                {rule.field && (
                  <label>
                    Equals
                    <input
                      value={rule.equals}
                      onChange={(e) => update({ equals: e.target.value })}
                    />
                  </label>
                )}
                <label>
                  Set status
                  <select
                    value={rule.status}
                    onChange={(e) => update({ status: e.target.value })}
                  >
                    {statuses.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <button
                  onClick={() =>
                    patch({ rules: ruleList.filter((_, j) => j !== i) })
                  }
                >
                  Remove rule
                </button>
              </div>
            );
          })}
          <button
            onClick={() =>
              patch({
                rules: [
                  ...ruleList,
                  {
                    trigger: "submit",
                    field: "",
                    equals: "",
                    status: "review",
                    afterHours: 24,
                  },
                ],
              })
            }
          >
            Add rule
          </button>
        </details>
      )}
      <button className="primary" onClick={() => save(schema)}>
        Save collection settings
      </button>
      <p>
        <small>
          Settings and responses are stored separately from this page. Saving
          takes effect immediately. Page editors manage responses.
        </small>
      </p>
    </fieldset>
  );
}
export function Collection({
  documentId,
  blockId,
  workshopExample = false,
  kind,
  editing,
}: {
  documentId: string;
  blockId: string;
  workshopExample?: boolean;
  kind: string;
  editing: boolean;
}) {
  const [view, setView] = useState<View>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [values, setValues] = useState<Values>({});
  const [current, setCurrent] = useState<Entry>();
  const [layout, setLayout] = useState("table");
  const [filter, setFilter] = useState("");
  const [deleteID, setDeleteID] = useState("");
  const [reload, setReload] = useState(0);
  const [archive, setArchive] = useState<{
    schema: Schema;
    history?: Schema[];
    records: Entry[];
  }>();
  const [retry, setRetry] = useState<{ signature: string; id: string }>();
  const endpoint =
    "/api/documents/" +
    encodeURIComponent(documentId) +
    "/blocks/" +
    encodeURIComponent(blockId);
  useEffect(() => {
    let active = true;
    request(endpoint)
      .then((data) => {
        if (active) {
          setError("");
          setView(data);
        }
      })
      .catch(() => {
        if (active) {
          setView(undefined);
          setError("Collection unavailable. Save this page and refresh.");
        }
      });
    return () => {
      active = false;
    };
  }, [endpoint, reload]);
  async function send(command: Command) {
    setBusy(true);
    setError("");
    setMessage("");
    const version = view?.schema.version ?? 0;
    const signature = JSON.stringify({ command, version });
    const requestId =
      retry?.signature === signature ? retry.id : crypto.randomUUID();
    try {
      const next: View = await request(endpoint, {
        method: "POST",
        body: JSON.stringify({ ...command, version, requestId }),
      });
      setView(next);
      setRetry(undefined);
      setDeleteID("");
      if (command.operation === "submit" || command.operation === "remove") {
        setValues({});
        setCurrent(undefined);
      }
      setMessage(
        command.operation === "preview"
          ? (next.preview?.length ?? 0) + " records would change"
          : command.operation === "submit"
            ? "Response saved"
            : "Updated",
      );
    } catch (err) {
      setRetry({ signature, id: requestId });
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }
  const schema = view?.schema?.version ? view.schema : undefined;
  const answer = (f: Field) => values[f.id] ?? (f.default ? [f.default] : []);
  const active: Field[] = [];
  for (const f of schema?.fields ?? [])
    if (
      !f.when ||
      active.some(
        (prev) => prev.id === f.when && answer(prev).includes(f.equals ?? ""),
      )
    )
      active.push(f);
  const entries =
    view?.records.filter((r) => !filter || r.status === filter) ?? [];
  const form = kind === "form";
  const manager = view?.manager && editing && !view.archived;
  const isMine = (r: Entry) => r.mine;
  return (
    <div className="workspace-block">
      <div className="actions">
        <h3>{schema?.title ?? "New " + kind}</h3>
        <button disabled={busy} onClick={() => setReload((v) => v + 1)}>
          Refresh
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!view && !error && <p>Loading…</p>}
      {view?.archived && (
        <p>
          Historical archive · Read only. Actions and public results are
          disabled.
        </p>
      )}
      {editing && view?.manager && schema && (
        <button
          onClick={() =>
            download(
              new Blob(
                [
                  JSON.stringify(
                    { schema, history: view.history, records: view.records },
                    null,
                    2,
                  ),
                ],
                { type: "application/json" },
              ),
              "collection.json",
            )
          }
        >
          Export schema and records
        </button>
      )}
      {manager && !schema && (
        <details>
          <summary>Import historical records</summary>
          <p>
            Use a mapped Kollab collection JSON file. Imports remain closed and
            cannot run rules.
          </p>
          <input
            type="file"
            accept=".json"
            aria-label="Mapped records"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              setArchive(undefined);
              if (!f) return;
              try {
                if (f.size > 8 * 1024 * 1024) throw Error();
                const parsed = JSON.parse(await f.text());
                if (
                  parsed?.schema?.kind !== kind ||
                  !Array.isArray(parsed.records) ||
                  !parsed.records.length
                )
                  throw Error();
                setArchive({
                  schema: parsed.schema,
                  history: parsed.history,
                  records: parsed.records,
                });
              } catch {
                setError(
                  "Expected a matching collection with records, up to 8 MiB.",
                );
              }
            }}
          />
          {archive && (
            <button
              disabled={busy}
              onClick={() => send({ operation: "archive", ...archive })}
            >
              Archive {archive.records.length} records
            </button>
          )}
        </details>
      )}
      {manager && (
        <details open={!schema}>
          <summary>Edit settings</summary>
          {workshopExample && !schema && (
            <p>
              Workshop example · Review the sample settings before saving. Use
              fictional answers.
            </p>
          )}
          <Designer
            key={schema?.version ?? 0}
            base={schema ?? initial(kind, workshopExample)}
            disabled={busy}
            save={(data) => send({ operation: "configure", schema: data })}
          />
        </details>
      )}
      {view && !schema && !manager && (
        <p>Waiting for an editor to configure this collection.</p>
      )}
      {view && schema && (
        <>
          <div className="controls">
            <b>{view.closed ? "Closed" : "Open"}</b>
            {schema.closing && (
              <small>Closes {new Date(schema.closing).toLocaleString()}</small>
            )}
            {manager && (
              <button
                disabled={busy}
                onClick={() =>
                  send({ operation: view.closed ? "open" : "close" })
                }
              >
                {view.closed ? "Reopen" : "Close collection"}
              </button>
            )}
            {schema.anonymous && (
              <small>
                Names omitted. Confidential anonymity is not guaranteed.
              </small>
            )}
          </div>
          {view.eligible === false ? (
            <p>Only listed participants may submit.</p>
          ) : !view.closed && (!view.submitted || schema.repeat || current) ? (
            <fieldset disabled={busy}>
              <legend>{current ? "Update response" : "Your response"}</legend>
              {active.map((f, i) => {
                if (kind === "survey" && f.kind === "rating") {
                  if (active[i - 1]?.kind === "rating") return null;
                  const group: Field[] = [];
                  for (let j = i; active[j]?.kind === "rating"; j++)
                    group.push(active[j]);
                  const scores = ["1", "2", "3", "4", "5"];
                  return (
                    <div className="scroll" key={f.id}>
                      <table>
                        <thead>
                          <tr>
                            <th>Rating</th>
                            {scores.map((c) => (
                              <th key={c}>{c}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {group.map((row) => (
                            <tr key={row.id}>
                              <th scope="row">
                                {row.label}
                                {row.required ? " *" : ""}
                              </th>
                              {scores.map((c) => (
                                <td key={c}>
                                  <input
                                    type="radio"
                                    name={blockId + row.id}
                                    aria-label={row.label + " " + c}
                                    checked={answer(row).includes(c)}
                                    onChange={() =>
                                      setValues({ ...values, [row.id]: [c] })
                                    }
                                  />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                }
                const value = answer(f);
                const change = (items: string[]) =>
                  setValues({ ...values, [f.id]: items });
                return (
                  <div key={f.id}>
                    <strong>
                      {f.label}
                      {f.required ? " *" : ""}
                    </strong>
                    <div className="controls">
                      {f.kind === "related" ? (
                        <select
                          aria-label={f.label}
                          value={value[0] ?? ""}
                          onChange={(e) =>
                            change(e.target.value ? [e.target.value] : [])
                          }
                        >
                          <option value="">No related request</option>
                          {view.records
                            .filter((r) => r.mine && r.id !== current?.id)
                            .map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.values[schema.fields[0].id]?.join(", ") ||
                                  "Request"}{" "}
                                · {r.id}
                              </option>
                            ))}
                        </select>
                      ) : choices.includes(f.kind) || f.kind === "rating" ? (
                        (f.kind === "rating"
                          ? ["1", "2", "3", "4", "5"]
                          : (f.choices ?? [])
                        ).map((option) => (
                          <label key={option}>
                            <input
                              type={
                                f.kind === "multiple" ? "checkbox" : "radio"
                              }
                              name={blockId + f.id}
                              checked={value.includes(option)}
                              onChange={(e) =>
                                change(
                                  f.kind === "multiple"
                                    ? e.target.checked
                                      ? [...value, option]
                                      : value.filter((x) => x !== option)
                                    : [option],
                                )
                              }
                            />
                            {option}
                          </label>
                        ))
                      ) : (
                        <input
                          aria-label={f.label}
                          type={f.kind === "person" ? "text" : f.kind}
                          value={value[0] ?? ""}
                          onChange={(e) => change([e.target.value])}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
              <button
                className="primary"
                onClick={() =>
                  send({
                    operation: "submit",
                    id: current?.id,
                    revision: current?.revision,
                    values,
                  })
                }
              >
                {current
                  ? "Update response"
                  : kind === "poll"
                    ? "Vote"
                    : "Submit response"}
              </button>
              {current && (
                <button
                  onClick={() => {
                    setCurrent(undefined);
                    setValues({});
                  }}
                >
                  Cancel
                </button>
              )}
            </fieldset>
          ) : (
            view.submitted && <small>Response recorded</small>
          )}
          {schema.resultsAfterClose &&
            !view.closed &&
            !view.manager &&
            schema.results && <p>Results will be available after closing.</p>}
          {view.manager && !!view.history?.length && (
            <details>
              <summary>Question versions and response counts</summary>
              {[...view.history, schema].map((v) => (
                <p key={v.version}>
                  Version {v.version} · {v.title} ·{" "}
                  {view.records.filter((r) => r.version === v.version).length}{" "}
                  submitted · {v.fields.map((f) => f.label).join(", ")}
                </p>
              ))}
            </details>
          )}
          {view.counts && (
            <div>
              <b>{view.total} responses</b>
              {schema.fields
                .filter((f) => view.counts?.[f.id])
                .map((f) => (
                  <div key={f.id}>
                    <p>{f.label}</p>
                    {Object.entries(view.counts?.[f.id] ?? {}).map(([k, v]) => (
                      <div className="controls" key={k}>
                        <span>{k}</span>
                        <progress value={v} max={Math.max(1, view.total)} />
                        <b>{v}</b>
                      </div>
                    ))}
                  </div>
                ))}
            </div>
          )}
          {form && manager && (
            <div className="controls">
              <button
                disabled={busy}
                onClick={() => send({ operation: "preview" })}
              >
                Preview manual rules
              </button>
              {!!view.preview?.length && (
                <details>
                  <summary>Review proposed changes</summary>
                  {view.preview.map((target) => (
                    <p key={target.id}>
                      {target.id} · revision {target.revision} · {target.before}{" "}
                      → {target.after}
                    </p>
                  ))}
                </details>
              )}
              {!!view.preview?.length && (
                <button
                  disabled={busy}
                  onClick={() =>
                    send({ operation: "run", targets: view.preview })
                  }
                >
                  Apply to {view.preview.length} records
                </button>
              )}
              <details>
                <summary>Change history</summary>
                {view.changes?.map((c, i) => (
                  <p key={i}>
                    {new Date(c.at * 1000).toLocaleString()} · {c.recordId} ·{" "}
                    {c.before} → {c.after} · {c.actor}
                  </p>
                ))}
              </details>
            </div>
          )}
          {view.records.length > 0 && (
            <>
              <div className="controls">
                {form && (
                  <label>
                    View
                    <select
                      value={layout}
                      onChange={(e) => setLayout(e.target.value)}
                    >
                      <option value="table">Table and actions</option>
                      <option value="status">Status board</option>
                      {schema.fields
                        .filter((f) => f.kind === "date")
                        .map((f) => (
                          <option key={f.id} value={"calendar:" + f.id}>
                            Calendar by {f.label}
                          </option>
                        ))}
                      {schema.fields
                        .filter((f) => f.kind === "date")
                        .map((f) => (
                          <option key={f.id} value={"date:" + f.id}>
                            Agenda by {f.label}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                {form && (
                  <label>
                    Filter by status
                    <select
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      <option value="">All</option>
                      {statuses.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                )}
                <button
                  onClick={() =>
                    exportCSV(
                      [
                        [
                          "ID",
                          ...(!schema.anonymous ? ["Owner"] : []),
                          "Status",
                          "Schema version",
                          "Revision",
                          ...schema.fields.map((f) => f.label),
                        ],
                        ...entries.map((r) => [
                          r.id,
                          ...(!schema.anonymous ? [r.owner ?? ""] : []),
                          r.status,
                          String(r.version ?? schema.version),
                          String(r.revision),
                          ...schema.fields.map(
                            (f) => r.values[f.id]?.join("; ") ?? "",
                          ),
                        ]),
                      ],
                      "responses",
                    )
                  }
                >
                  Download visible responses
                </button>
              </div>
              {form && layout.startsWith("calendar:") ? (
                <FormCalendar
                  key={layout}
                  entries={entries}
                  field={layout.slice(9)}
                  title={schema.fields[0].id}
                />
              ) : form && layout !== "table" ? (
                <div className="records-board">
                  {Array.from(
                    new Set(
                      entries.map((r) =>
                        layout === "status"
                          ? r.status
                          : r.values[layout.slice(5)]?.[0] || "Unscheduled",
                      ),
                    ),
                  )
                    .sort()
                    .map((group) => (
                      <section key={group}>
                        <h4>{group}</h4>
                        {entries
                          .filter(
                            (r) =>
                              (layout === "status"
                                ? r.status
                                : r.values[layout.slice(5)]?.[0] ||
                                  "Unscheduled") === group,
                          )
                          .map((r) => (
                            <details key={r.id}>
                              <summary>
                                {r.values[schema.fields[0].id]?.join(", ") ||
                                  r.id}{" "}
                                · {r.status}
                              </summary>
                              {schema.fields.map((f) => (
                                <p key={f.id}>
                                  {f.label} · {r.values[f.id]?.join(", ")}
                                </p>
                              ))}
                            </details>
                          ))}
                      </section>
                    ))}
                </div>
              ) : (
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        {schema.fields.map((f) => (
                          <th key={f.id}>{f.label}</th>
                        ))}
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {entries.map((r) => (
                        <tr key={r.id}>
                          {schema.fields.map((f) => (
                            <td key={f.id}>{r.values[f.id]?.join(", ")}</td>
                          ))}
                          <td>
                            {form && <b>{r.status}</b>}
                            <div className="controls">
                              {!view.closed &&
                                view.eligible !== false &&
                                isMine(r) && (
                                  <button
                                    onClick={() => {
                                      setCurrent(r);
                                      setValues(r.values);
                                    }}
                                  >
                                    Edit response
                                  </button>
                                )}
                              {form && (manager || view.reviewer) && (
                                <>
                                  <select
                                    aria-label="Review"
                                    disabled={busy}
                                    value={r.status}
                                    onChange={(e) =>
                                      send({
                                        operation: "review",
                                        id: r.id,
                                        revision: r.revision,
                                        status: e.target.value,
                                      })
                                    }
                                  >
                                    {statuses.map((t) => (
                                      <option key={t}>{t}</option>
                                    ))}
                                  </select>
                                  {manager && (
                                    <button
                                      disabled={busy}
                                      onClick={() =>
                                        send({
                                          operation: "undo",
                                          id: r.id,
                                          revision: r.revision,
                                        })
                                      }
                                    >
                                      Undo status
                                    </button>
                                  )}
                                </>
                              )}
                              {form &&
                                (manager || (!view.closed && isMine(r))) && (
                                  <button
                                    disabled={busy}
                                    onClick={() =>
                                      deleteID === r.id
                                        ? send({
                                            operation: "remove",
                                            id: r.id,
                                            revision: r.revision,
                                          })
                                        : setDeleteID(r.id)
                                    }
                                  >
                                    {deleteID === r.id
                                      ? "Confirm deletion"
                                      : "Remove"}
                                  </button>
                                )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function FormCalendar({
  entries,
  field,
  title,
}: {
  entries: Entry[];
  field: string;
  title: string;
}) {
  const events = entries.flatMap((r) => {
    const value = r.values[field]?.[0];
    if (!value) return [];
    const start = parseISO(value);
    if (!Number.isFinite(start.getTime())) return [];
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return [
      {
        start,
        end,
        allDay: true,
        title: (r.values[title]?.join(", ") || r.id) + " · " + r.status,
      },
    ];
  });
  return (
    <div className="form-calendar">
      <p>
        {events.length} scheduled · {entries.length - events.length} unscheduled
      </p>
      <Calendar
        localizer={localizer}
        events={events}
        views={["month", "agenda"]}
        defaultDate={events[0]?.start}
        style={{ height: 480 }}
      />
    </div>
  );
}
