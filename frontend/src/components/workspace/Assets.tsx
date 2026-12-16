import { useState, useEffect, useId } from "react";
import { request } from "../../services/api";
import { exportCSV } from "./download";

interface Asset {
  links?: string[];
  canShowTickets?: boolean;
  key: string;
  label: string;
  type: string;
  values: Record<string, string[]>;
}
export function Assets({
  documentId,
  name,
  save,
  editing,
}: {
  documentId: string;
  name: string;
  save: (v: string) => void;
  editing: boolean;
}) {
  const [selection, select] = useState("");
  const [issues, setIssues] = useState<{
    view: string;
    object: string;
    items?: { key: string; title: string; link: string }[];
  }>();
  const [span, setSpan] = useState(1);
  const [page, setPage] = useState(1);
  const [version, refresh] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    rows: Asset[];
    updated: string;
  }>();
  const [error, setError] = useState(false);
  const key = JSON.stringify([documentId, name, page, span, version]);
  useEffect(() => {
    if (!name || !documentId) return;
    let active = true;
    const load = () => {
      setResult(undefined);
      setError(false);
      request(
        "/api/documents/" +
          encodeURIComponent(documentId) +
          "/assets?" +
          new URLSearchParams({
            view: name,
            window: String(span),
            page: String(page),
          }),
      )
        .then((rows) => {
          if (active && Array.isArray(rows))
            setResult({ key, rows, updated: new Date().toLocaleTimeString() });
        })
        .catch(() => {
          if (active) setError(true);
        });
    };
    load();
    const invalidate = () => refresh((n) => n + 1);
    window.addEventListener("focus", invalidate);
    const timer = setInterval(invalidate, 60000);
    return () => {
      active = false;
      window.removeEventListener("focus", invalidate);
      clearInterval(timer);
    };
  }, [key, name, documentId, page, span]);
  const rows = result?.key === key ? result.rows : [];
  const selected = rows.find((row) => row.key === selection);
  const inbound = rows.filter((row) => row.links?.includes(selection));
  async function tickets() {
    try {
      const items = await request(
        "/api/documents/" +
          encodeURIComponent(documentId) +
          "/assets?" +
          new URLSearchParams({
            view: name,
            window: String(span),
            page: String(page),
            tickets: selection,
          }),
      );
      setIssues({ view: key, object: selection, items });
    } catch {
      setIssues({ view: key, object: selection });
    }
  }
  const attributes = Array.from(
    new Set(rows.flatMap((a) => Object.keys(a.values))),
  );
  const header = ["Key", "Object", "Type", ...attributes];
  const records = rows.map((a) => [
    a.key,
    a.label,
    a.type,
    ...attributes.map((k) => a.values[k]?.join(", ") ?? ""),
  ]);
  return (
    <div className="workspace-block">
      <div className="actions">
        <h3>Assets · {name || "Select a view"}</h3>
        <button onClick={() => refresh((n) => n + 1)}>Refresh</button>
      </div>
      {editing && (
        <ViewPicker
          key={JSON.stringify([documentId, name])}
          documentId={documentId}
          name={name}
          version={version}
          save={(v) => {
            setPage(1);
            select("");
            save(v);
          }}
        />
      )}
      {error ? (
        <p role="alert">
          View unavailable. Check the connection and your access.
        </p>
      ) : name && result?.key === key ? (
        <>
          {selected && (
            <fieldset>
              <legend>
                {selected.label} · {selected.key}
              </legend>
              <dl>
                {Object.entries(selected.values).map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v.join(", ")}</dd>
                  </div>
                ))}
              </dl>
              <small>Relationships in these results</small>
              <div className="controls">
                {inbound.map((asset) => (
                  <button key={asset.key} onClick={() => select(asset.key)}>
                    {asset.key} →
                  </button>
                ))}
                <b>{selected.key}</b>
                {Array.from(new Set(selected.links)).map((link) => (
                  <button key={link} onClick={() => select(link)}>
                    → {link}
                  </button>
                ))}
              </div>
              {selected.canShowTickets && (
                <button onClick={tickets}>Show related Jira issues</button>
              )}
              {issues?.view === key &&
                issues?.object === selection &&
                (issues.items ? (
                  issues.items.length ? (
                    issues.items.map((t) => (
                      <p key={t.key}>
                        <a href={t.link} rel="noreferrer">
                          {t.key} · {t.title}
                        </a>
                      </p>
                    ))
                  ) : (
                    <p>No linked issues</p>
                  )
                ) : (
                  <p role="alert">Issues unavailable</p>
                ))}
            </fieldset>
          )}
          <small>Last refreshed {result.updated}</small>
          {rows.length === 0 ? (
            <p>No matching assets</p>
          ) : (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {header.map((s, i) => (
                      <th key={i}>{s}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {records.map((r, i) => (
                    <tr key={i}>
                      {r.map((s, j) => (
                        <td key={j}>
                          {j === 0 ? (
                            <button onClick={() => select(s)}>{s}</button>
                          ) : (
                            s
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="controls">
            <label>
              <input
                type="checkbox"
                checked={span === 3}
                onChange={(e) => {
                  setSpan(e.target.checked ? 3 : 1);
                  setPage(1);
                  select("");
                }}
              />
              Follow references across up to three pages
            </label>
            <button
              disabled={page === 1}
              onClick={() => setPage(Math.max(1, page - span))}
            >
              Previous
            </button>
            <span>
              {span === 1 ? "Page " + page : "Starting at page " + page}
            </span>
            <button
              disabled={rows.length < 25 * span || page + 2 * span - 1 > 10000}
              onClick={() => setPage(page + span)}
            >
              Next
            </button>
            <button
              disabled={!rows.length}
              onClick={() => exportCSV([header, ...records], "assets")}
            >
              {span === 1 ? "Download page" : "Download results"}
            </button>
          </div>
        </>
      ) : name ? (
        <p>Loading assets…</p>
      ) : null}
    </div>
  );
}

function ViewPicker({
  name,
  documentId,
  version,
  save,
}: {
  name: string;
  documentId: string;
  version: number;
  save: (name: string) => void;
}) {
  const [field, setField] = useState(name);
  const list = useId();
  const [loaded, setViews] = useState<{ version: number; names: string[] }>();
  const views = loaded?.version === version ? loaded.names : [];
  useEffect(() => {
    if (!documentId) return;
    let active = true;
    request(
      "/api/documents/" + encodeURIComponent(documentId) + "/assets?views=1",
    )
      .then((data) => {
        if (active && Array.isArray(data))
          setViews({
            version,
            names: data.filter((v) => typeof v === "string"),
          });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [documentId, version]);
  return (
    <div className="controls">
      <label>
        Approved view
        <input
          list={list}
          value={field}
          onChange={(e) => setField(e.target.value)}
        />
      </label>
      <datalist id={list}>
        {views.map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <button
        onClick={() => {
          save(field.trim());
        }}
      >
        Apply
      </button>
    </div>
  );
}
