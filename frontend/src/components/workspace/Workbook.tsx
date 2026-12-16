import { useState } from "react";
import {
  column,
  evaluator,
  newSheet,
  readBook,
  writeBook,
  type Sheet,
} from "./calculations";
import { download, exportCSV } from "./download";
export function Workbook({
  sheets,
  save,
  editing,
}: {
  sheets: Sheet[];
  save: (s: Sheet[]) => void;
  editing: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [focus, setFocus] = useState("");
  const [error, setError] = useState("");
  const sheet = sheets[index] ?? sheets[0];
  if (!sheet?.rows?.[0])
    return (
      <button disabled={!editing} onClick={() => save([newSheet("Sheet1")])}>
        Create workbook
      </button>
    );
  const resolve = evaluator(sheets);
  const rows = sheet.rows;
  const total = sheets.reduce(
    (n, s) => n + s.rows.length * s.rows[0].length,
    0,
  );
  function change(i: number, j: number, value: string) {
    update(
      rows.map((row, k) =>
        k === i ? row.map((v, l) => (l === j ? value : v)) : row,
      ),
    );
  }
  const update = (rows: string[][]) =>
    save(sheets.map((s) => (s === sheet ? { ...sheet, rows } : s)));
  return (
    <div className="workspace-block">
      <div className="actions">
        <h3>Workbook</h3>
        <div className="controls">
          <button
            onClick={async () => {
              try {
                download(new Blob([await writeBook(sheets)]), "workbook.xlsx");
              } catch {
                setError("Could not export workbook");
              }
            }}
          >
            Download XLSX
          </button>
          <button
            onClick={() =>
              exportCSV(
                rows.map((r, i) => r.map((_, j) => resolve(sheet, i, j))),
                sheet.name,
              )
            }
          >
            Download values
          </button>
        </div>
      </div>
      {editing && (
        <>
          <small>
            Import adds worksheets with values, supported formulas and simple
            dropdowns. Keep the original file for formatting and unsupported
            features. Use =A1+B2 or =SUM(A1:A5).
          </small>
          <div className="controls">
            <input
              aria-label="Import workbook"
              type="file"
              accept=".xlsx"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const incoming = await readBook(file);
                  const empty =
                    sheets.length === 1 &&
                    sheet.rows.every((r) => r.every((c) => !c));
                  if (
                    !empty &&
                    total +
                      incoming.reduce(
                        (n, s) => n + s.rows.length * s.rows[0].length,
                        0,
                      ) >
                      10000
                  )
                    throw Error("Limit of 10,000 cells");
                  if (
                    !empty &&
                    incoming.some((a) =>
                      sheets.some(
                        (b) => a.name.toLowerCase() === b.name.toLowerCase(),
                      ),
                    )
                  )
                    throw Error(
                      "Duplicate sheet name. Rename it in the original workbook.",
                    );
                  setError("");
                  save(empty ? incoming : [...sheets, ...incoming]);
                  setIndex(empty ? 0 : sheets.length);
                } catch (err) {
                  setError(
                    err instanceof Error ? err.message : "Import failed",
                  );
                }
              }}
            />
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="controls">
        {sheets.map((s, i) => (
          <button
            key={i}
            className={s === sheet ? "primary" : ""}
            onClick={() => setIndex(i)}
          >
            {s.name}
          </button>
        ))}
        {editing && (
          <button
            onClick={() => {
              if (total + 20 > 10000) return setError("Limit of 10,000 cells");
              let n = sheets.length + 1;
              while (sheets.some((s) => s.name.toLowerCase() === "sheet" + n))
                n++;
              save([...sheets, newSheet("Sheet" + n)]);
              setIndex(sheets.length);
            }}
          >
            + Sheet
          </button>
        )}
      </div>
      {editing && (
        <details key={sheet.name}>
          <summary>Cell dropdown</summary>
          <form
            className="controls"
            onSubmit={(e) => {
              e.preventDefault();
              const values = new FormData(e.currentTarget);
              const id = String(values.get("address")).trim().toUpperCase();
              const options = String(values.get("choices"))
                .split(",")
                .map((v) => v.trim())
                .filter(Boolean);
              const i = Number(id.match(/[0-9]+$/)?.[0]) - 1;
              const j = rows[0].findIndex((_, j) => column(j) + (i + 1) === id);
              if (j < 0 || !rows[i])
                return setError("Choose a cell on this sheet.");
              if (
                options.join(",").length > 253 ||
                options.some((o) => o.includes('"')) ||
                new Set(options).size !== options.length
              )
                return setError(
                  "Use distinct options under 254 characters without quotes.",
                );
              if (options.length && rows[i][j] && !options.includes(rows[i][j]))
                return setError(
                  "Include the existing value or clear the cell first.",
                );
              const lists = { ...sheet.lists };
              if (options.length) lists[id] = options;
              else delete lists[id];
              setError("");
              save(sheets.map((s) => (s === sheet ? { ...s, lists } : s)));
            }}
          >
            <label>
              Cell
              <input name="address" required placeholder="A1" />
            </label>
            <label>
              Options separated by commas
              <input name="choices" placeholder="Leave empty to remove" />
            </label>
            <button>Apply dropdown</button>
          </form>
        </details>
      )}
      <div className="scroll sheet">
        <table>
          <thead>
            <tr>
              <th>#</th>
              {rows[0].map((_, j) => (
                <th key={j}>{column(j)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <th>{i + 1}</th>
                {r.map((cell, j) => {
                  const id = column(j) + (i + 1);
                  const output = resolve(sheet, i, j);
                  return (
                    <td key={j}>
                      {editing && sheet.lists?.[id]?.length ? (
                        <select
                          aria-label={id}
                          value={cell}
                          onChange={(e) => change(i, j, e.target.value)}
                        >
                          <option value=""></option>
                          {sheet.lists[id].map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      ) : editing ? (
                        <input
                          aria-label={id}
                          value={focus === id ? cell : output}
                          onFocus={() => setFocus(id)}
                          onBlur={() => setFocus("")}
                          onChange={(e) => change(i, j, e.target.value)}
                        />
                      ) : (
                        output
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <div className="controls">
          <button
            disabled={rows.length >= 2000 || total + rows[0].length > 10000}
            onClick={() => update([...rows, rows[0].map(() => "")])}
          >
            Add row
          </button>
          <button
            disabled={rows[0].length >= 100 || total + rows.length > 10000}
            onClick={() => update(rows.map((r) => [...r, ""]))}
          >
            Add column
          </button>
        </div>
      )}
    </div>
  );
}
