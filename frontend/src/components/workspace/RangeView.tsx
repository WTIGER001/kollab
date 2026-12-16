import { useState } from "react";
import { address, column, evaluator, type Sheet } from "./calculations";

export type RangeSelection = { sheet: string; cells: string };
export function RangeView({
  sheets,
  initial,
  save,
}: {
  sheets: Sheet[];
  initial?: RangeSelection;
  save?: (v: RangeSelection) => void;
}) {
  const [name, setName] = useState(initial?.sheet ?? sheets[0]?.name);
  const [cells, setCells] = useState(initial?.cells ?? "A1");
  const sheet = sheets.find((s) => s.name === name);
  const resolve = evaluator(sheets);
  let result;
  try {
    const range = cells.trim().toUpperCase().split(":");
    const [r, c] = address(range[0]),
      [end, last] = address(range[1] ?? range[0]);
    if (
      !sheet ||
      range.length > 2 ||
      end < r ||
      last < c ||
      end >= sheet.rows.length ||
      last >= sheet.rows[0].length ||
      (end - r + 1) * (last - c + 1) > 1000
    )
      throw Error();
    result = sheet.rows
      .slice(r, end + 1)
      .map((row, i) =>
        row.slice(c, last + 1).map((_, j) => resolve(sheet, i + r, j + c)),
      );
  } catch {
    result = undefined;
  }
  return (
    <div className="workspace-block">
      <b>
        {name} · {cells}
      </b>
      {save && (
        <div className="controls">
          <label>
            Source sheet
            <select value={name} onChange={(e) => setName(e.target.value)}>
              {sheets.map((s) => (
                <option key={s.name}>{s.name}</option>
              ))}
            </select>
          </label>
          <label>
            Cells
            <input
              value={cells}
              placeholder="A1:B5"
              onChange={(e) => setCells(e.target.value)}
            />
          </label>
          <button
            disabled={!result}
            onClick={() =>
              save({ sheet: name, cells: cells.trim().toUpperCase() })
            }
          >
            Use this range
          </button>
          {sheet && (
            <small>
              Last cell {column(sheet.rows[0].length - 1) + sheet.rows.length}
            </small>
          )}
        </div>
      )}
      {result ? (
        <div className="scroll">
          <table>
            <tbody>
              {result.map((row, i) => (
                <tr key={i}>
                  {row.map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>Choose up to 1,000 cells within an available sheet.</p>
      )}
    </div>
  );
}
