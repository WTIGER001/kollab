import { useState } from "react";
import { request } from "../services/api";
import type { Page } from "./ReviewResults";

type Evidence = {
  title: string;
  documentId: string;
  passage: number;
  text: string;
};
type Report = {
  pages: number;
  passages: number;
  conflicts: {
    kind: string;
    reason: string;
    left: Evidence;
    right: Evidence;
  }[];
};

export function Consistency({ pages }: { pages: Page[] }) {
  const [focus, setFocus] = useState("");
  const [report, setReport] = useState<Report>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function check() {
    setBusy(true);
    setReport(undefined);
    setError("");
    try {
      setReport(
        await request("/api/maintenance/consistency", {
          method: "POST",
          body: JSON.stringify({
            ids: pages.map((p) => p.id),
            instruction: focus,
          }),
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Comparison unavailable.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h2>Cross-page consistency</h2>
      <p>
        Compare 2–10 editable pages for contradictory instructions, outdated
        terms and conflicting facts. One request sends their supported passages
        together. No pages are changed.
      </p>
      <label>
        What should match? (optional)
        <textarea
          disabled={busy}
          placeholder="Check version requirements, setup steps and product names."
          value={focus}
          onChange={(e) => {
            setFocus(e.target.value);
            setReport(undefined);
          }}
        />
      </label>
      <button
        disabled={busy || pages.length < 2 || pages.length > 10}
        className="primary"
        onClick={check}
      >
        Compare {pages.length} pages
      </button>
      {busy && <div role="status">Checking passages across pages…</div>}
      {error && <p role="alert">{error}</p>}
      {report && (
        <>
          <div role="status">
            <strong>
              {report.conflicts.length || "No"} possible{" "}
              {report.conflicts.length === 1 ? "conflict" : "conflicts"}
            </strong>{" "}
            · {report.pages} pages · {report.passages} passages
          </div>
          {report.conflicts.map((c, i) => (
            <article key={i}>
              <div>
                <span className="finding-level">{c.kind}</span>
              </div>
              <strong>{c.reason}</strong>
              {[c.left, c.right].map((s) => (
                <div key={s.documentId} className="note">
                  <strong>
                    {s.title} · Passage {s.passage}
                  </strong>
                  <div className="prose">{s.text}</div>
                </div>
              ))}
            </article>
          ))}
        </>
      )}
    </>
  );
}
