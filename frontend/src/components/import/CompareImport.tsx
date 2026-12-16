import { useState } from "react";
import type { ConversionPage, ConversionReport } from "../../services/api";
export function CompareImport({
  pages,
  onSelect,
  disabled,
}: {
  pages: ConversionPage[];
  onSelect: (digest?: string) => void;
  disabled: boolean;
}) {
  const [prior, setPrior] = useState<ConversionReport>();
  const [problem, setProblem] = useState("");
  const [loading, setLoading] = useState(false);
  function reset() {
    setPrior(undefined);
    setProblem("");
    onSelect(undefined);
  }
  async function compare(file: File) {
    setLoading(true);
    onSelect("");
    setProblem("");
    setPrior(undefined);
    try {
      if (file.size > 16 * 1024 * 1024) throw Error();
      const report = JSON.parse(await file.text());
      if (
        !report?.sourceSaved ||
        !Array.isArray(report.pages) ||
        !/^[a-f0-9]{64}$/.test(report.archiveSha256) ||
        !report.pages.every(
          (p: ConversionPage) =>
            typeof p?.sourcePath === "string" && typeof p?.title === "string",
        )
      )
        throw Error();
      setPrior(report);
      onSelect(report.archiveSha256);
    } catch {
      setProblem(
        "Choose the JSON report downloaded after a PostgreSQL import or clear this comparison.",
      );
    } finally {
      setLoading(false);
    }
  }
  const originals = new Map(prior?.pages?.map((p) => [p.sourcePath, p]));
  const current = new Set(pages.map((p) => p.sourcePath));
  return (
    <div className="workspace-block">
      <label>
        Compare a previous import (optional){" "}
        <input
          key={prior?.archiveSha256 ?? "select"}
          type="file"
          accept=".json"
          disabled={disabled || loading}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) compare(f);
          }}
        />
      </label>
      <p>
        Choose the previous summary from this same space and destination. The
        server checks the saved original. Unchanged pages are reused. New and
        changed pages become separate copies. No pages are deleted.
      </p>
      {problem && <p role="alert">{problem}</p>}
      {prior && (
        <details open>
          <summary>Planned changes</summary>
          <ul>
            {pages.map((p) => {
              const base = originals.get(p.sourcePath);
              return (
                <li key={p.sourcePath}>
                  {p.title} ·{" "}
                  {!base
                    ? "New"
                    : p.fingerprint && base.fingerprint === p.fingerprint
                      ? base.destinationId
                        ? "Reuse"
                        : "Check prior target"
                      : "New review copy"}
                </li>
              );
            })}
            {prior.pages
              ?.filter((p) => !current.has(p.sourcePath))
              .map((p) => (
                <li key={p.sourcePath}>
                  {p.title} · Absent from export, keep existing page
                </li>
              ))}
          </ul>
        </details>
      )}
      {(prior || problem) && (
        <button disabled={disabled} onClick={reset}>
          Clear comparison
        </button>
      )}
    </div>
  );
}
