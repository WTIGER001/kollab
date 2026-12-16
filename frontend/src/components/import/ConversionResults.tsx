import { useState } from "react";
import {
  API_BASE_URL,
  request,
  getApiToken,
  type ConversionReport,
} from "../../services/api";
import { download, exportCSV } from "../workspace/download";
import "../workspace/workspace.css";

export function ConversionResults({
  report,
  teamId,
  projectId,
}: {
  report: ConversionReport;
  teamId?: string;
  projectId?: string;
}) {
  const [error, setError] = useState("");
  const [rollbackCount, setRollbackCount] = useState<number>();
  const rollbackURL = "/api/migration/confluence/rollback/" + report.batchId;
  async function rollback() {
    setError("");
    try {
      if (rollbackCount) {
        await request(rollbackURL, {
          method: "POST",
          body: JSON.stringify({ count: rollbackCount }),
        });
        setRollbackCount(0);
      } else {
        const preview = await request(rollbackURL);
        setRollbackCount(preview.ids.length);
      }
    } catch (err) {
      setRollbackCount(undefined);
      setError(err instanceof Error ? err.message : "Rollback unavailable");
    }
  }
  const [filter, setFilter] = useState("all");
  const items = report.instances ?? [];
  const count = (key: string) => items.filter((i) => i.outcome === key).length;
  async function original() {
    setError("");
    try {
      const query = new URLSearchParams({
        sha256: report.archiveSha256 ?? "",
        teamId: teamId ?? "",
        projectId: projectId ?? "",
      });
      const res = await fetch(
        API_BASE_URL + "/api/migration/confluence/source?" + query,
        { headers: { Authorization: "Bearer " + getApiToken() } },
      );
      if (!res.ok) throw Error();
      download(await res.blob(), "confluence-source.zip");
    } catch {
      setError(
        "The original is unavailable. Check your destination permissions.",
      );
    }
  }
  return (
    <section className="workspace-block">
      <div className="actions">
        <strong>Block conversion · {items.length} found</strong>
        <button
          onClick={() =>
            download(
              new Blob([JSON.stringify(report, null, 2)], {
                type: "application/json",
              }),
              "conversion-report.json",
            )
          }
        >
          Download report
        </button>
        {!!items.length && (
          <button
            onClick={() =>
              exportCSV(
                [
                  [
                    "Source",
                    "Instance",
                    "Parent",
                    "Macro",
                    "Application key",
                    "Version",
                    "Schema",
                    "File",
                    "Outcome",
                    "Reason",
                    "Requirement",
                    "Owner",
                    "Replacement or retirement",
                    "Approver",
                    "Evidence",
                  ],
                  ...items.map((m) => [
                    m.sourcePath,
                    m.id,
                    m.parent ?? "",
                    m.name,
                    m.appKey ?? "",
                    m.appVersion ?? "",
                    m.schemaVersion ?? "",
                    m.attachment ?? "",
                    m.outcome,
                    m.reason ?? "",
                    m.requirement,
                    "",
                    "",
                    "",
                    "",
                  ]),
                ],
                "conversion-checklist",
              )
            }
          >
            Download review checklist
          </button>
        )}
      </div>
      <div className="controls">
        <label>
          Show{" "}
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All blocks</option>
            {["editable", "read-only", "blocked"].map((k) => (
              <option key={k} value={k}>
                {k} ({count(k)})
              </option>
            ))}
          </select>
        </label>
        <span>
          {count("editable")} editable · {count("read-only")} read-only ·{" "}
          {count("blocked")} blocked
        </span>
      </div>
      {items.length > 0 ? (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Source</th>
                <th>Block</th>
                <th>Conversion</th>
                <th>Check</th>
              </tr>
            </thead>
            <tbody>
              {items
                .filter((i) => filter === "all" || i.outcome === filter)
                .map((m, i) => (
                  <tr key={i}>
                    <td>{m.sourcePath}</td>
                    <td>
                      {m.name}
                      <br />
                      <small>
                        {m.id} {m.attachment}{" "}
                        {m.parent && " · inside " + m.parent} {m.appKey}{" "}
                        {m.appVersion}
                      </small>
                    </td>
                    <td>
                      {m.outcome} {m.reason}
                    </td>
                    <td>{m.requirement}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>
          No structured macros detected. Rendered exports may hide app content.
        </p>
      )}
      <small>
        Editable describes the converted block. Check its appearance, data and
        permissions before switching.
      </small>
      {report.sourceSaved && (
        <div className="controls">
          <button onClick={original}>Download original archive</button>
        </div>
      )}
      {report.batchId && (
        <div className="controls">
          {rollbackCount === 0 ? (
            <span role="status">
              New pages moved to Trash. The archive is retained.
            </span>
          ) : (
            <>
              <button onClick={rollback}>
                {rollbackCount
                  ? "Confirm moving " + rollbackCount + " new pages to Trash"
                  : "Review pilot rollback"}
              </button>
              {rollbackCount && (
                <button onClick={() => setRollbackCount(undefined)}>
                  Cancel
                </button>
              )}
            </>
          )}
        </div>
      )}
      {error && <div role="alert">{error}</div>}
    </section>
  );
}
