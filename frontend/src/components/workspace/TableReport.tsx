import { combine, pivot, matches, type Filter } from "./tableMath";
import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/core";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  XAxis,
  YAxis,
  ResponsiveContainer,
} from "recharts";
import { exportCSV } from "./download";

type Source = {
  pos: number;
  id: string;
  columns: string[];
  ids: string[];
  rows: string[][];
};
type Config = {
  tableId?: string;
  secondary?: string;
  leftKey?: string;
  rightKey?: string;
  mode?: string;
  group?: string;
  measure?: string;
  agg?: string;
  chart?: string;
};
function sources(editor: Editor) {
  const result: Source[] = [];
  editor.state.doc.descendants((n, pos) => {
    if (n.type.name !== "table") return;
    const ids: string[] = [],
      data: string[][] = [];
    n.forEach((row, _, i) => {
      const cells: string[] = [];
      row.forEach((cell) => {
        cells.push(cell.textContent);
        if (i === 0) ids.push(cell.attrs.columnId || "");
      });
      data.push(cells);
    });
    if (data.length)
      result.push({
        pos,
        id: n.attrs.tableId || "",
        columns: data[0],
        ids,
        rows: data.slice(1),
      });
    return false;
  });
  return result;
}
export function TableReport({
  editor,
  config,
  editing,
  save,
}: {
  editor: Editor;
  config: Config;
  editing: boolean;
  save: (patch: Config) => void;
}) {
  const [tables, setTables] = useState(() => sources(editor));
  const [filters, setFilters] = useState<Record<string, Filter>>({});
  const [sort, setSort] = useState<{ id: string; direction: number }[]>([]);
  useEffect(() => {
    const refresh = () => setTables(sources(editor));
    editor.on("update", refresh);
    return () => {
      editor.off("update", refresh);
    };
  }, [editor]);
  function bind(source: Source, second = false) {
    const table = editor.state.doc.nodeAt(source.pos);
    if (!table || table.type.name !== "table") return;
    const tx = editor.state.tr;
    const tableId =
      source.id && tables.filter((t) => t.id === source.id).length === 1
        ? source.id
        : crypto.randomUUID();
    tx.setNodeMarkup(source.pos, undefined, { ...table.attrs, tableId });
    const seen = new Set<string>();
    table.firstChild?.forEach((cell, pos) => {
      const id =
        cell.attrs.columnId && !seen.has(cell.attrs.columnId)
          ? cell.attrs.columnId
          : crypto.randomUUID();
      seen.add(id);
      tx.setNodeMarkup(source.pos + 2 + pos, undefined, {
        ...cell.attrs,
        columnId: id,
      });
    });
    editor.view.dispatch(tx);
    save({
      leftKey: second ? (primary?.ids[0] ?? "") : "",
      rightKey: second ? (seen.values().next().value ?? "") : "",
      ...(second ? { secondary: tableId } : { tableId, secondary: "" }),
      group: "",
      measure: "",
      agg: "count",
    });
    setFilters({});
    setSort([]);
  }
  const found = tables.filter((t) => t.id && t.id === config.tableId);
  const primary = found.length === 1 ? found[0] : undefined;
  const other = tables.filter(
    (t) => t.id && t.id === config.secondary && t !== primary,
  );
  const secondary = other.length === 1 ? other[0] : undefined;
  let table: Pick<Source, "columns" | "rows" | "ids"> | undefined = primary;
  let issue = "";
  if (primary && config.secondary) {
    if (!secondary) {
      table = undefined;
      issue = "Second table missing or duplicated. Rebind it to continue.";
    } else
      try {
        table = combine(
          primary,
          secondary,
          config.mode ?? "join",
          config.leftKey,
          config.rightKey,
        );
      } catch (err) {
        issue = (err as Error).message;
        table = undefined;
      }
  }
  const positions = new Map(
    table?.ids.map((id, i) => [id || "column-" + i, i]),
  );
  const activeFilters = Object.entries(filters).flatMap(([id, f]) => {
    const index = positions.get(id);
    return index === undefined || !f.value ? [] : [{ index, f }];
  });
  const rows =
    table?.rows
      .filter((row) =>
        activeFilters.every(({ index, f }) => matches(row[index] ?? "", f)),
      )
      .sort((a, b) => {
        for (const { id, direction } of sort) {
          const index = positions.get(id);
          if (index === undefined) continue;
          const result = (a[index] ?? "").localeCompare(
            b[index] ?? "",
            undefined,
            { numeric: true },
          );
          if (result) return result * direction;
        }
        return 0;
      }) ?? [];
  const group = table?.ids.indexOf(config.group ?? "") ?? -1,
    measure = table?.ids.indexOf(config.measure ?? "") ?? -1;
  const agg = config.agg ?? "count";
  const summary =
    group >= 0 && (measure >= 0 || agg === "count")
      ? pivot(rows, group, measure, agg)
      : [];
  const color = "var(--primary-color)";
  return (
    <div className="workspace-block">
      <h3>Live table report</h3>
      {editing && (
        <div className="controls">
          <label>
            Source table
            <select
              value={primary ? tables.indexOf(primary) : ""}
              onChange={(e) => bind(tables[Number(e.target.value)])}
            >
              <option disabled value="">
                Choose a table
              </option>
              {tables.map((t, i) => (
                <option key={i} value={i}>
                  {i + 1}. {t.columns.join(" · ").slice(0, 90)}
                </option>
              ))}
            </select>
          </label>
          {primary && (
            <label>
              Second table
              <select
                value={secondary ? tables.indexOf(secondary) : ""}
                onChange={(e) => {
                  if (e.target.value === "") {
                    save({ secondary: "", group: "", measure: "" });
                    setSort([]);
                    setFilters({});
                  } else bind(tables[Number(e.target.value)], true);
                }}
              >
                <option value="">None</option>
                {tables.map(
                  (t, i) =>
                    t !== primary && (
                      <option key={i} value={i}>
                        {i + 1}. {t.columns.join(" · ").slice(0, 90)}
                      </option>
                    ),
                )}
              </select>
            </label>
          )}
          {secondary && (
            <label>
              Combine
              <select
                value={config.mode ?? "join"}
                onChange={(e) => {
                  save({ mode: e.target.value, group: "", measure: "" });
                  setFilters({});
                  setSort([]);
                }}
              >
                <option value="join">Left join</option>
                <option value="append">Append matching columns</option>
              </select>
            </label>
          )}
          {primary &&
            secondary &&
            config.mode !== "append" &&
            (["leftKey", "rightKey"] as const).map((key) => {
              const src = key === "leftKey" ? primary : secondary;
              return (
                <label key={key}>
                  {key === "leftKey" ? "Source key" : "Second key"}
                  <select
                    value={config[key] || src.ids[0]}
                    onChange={(e) => {
                      save({ [key]: e.target.value, measure: "", group: "" });
                      setFilters({});
                      setSort([]);
                    }}
                  >
                    {config[key] && !src.ids.includes(config[key]!) && (
                      <option disabled value={config[key]}>
                        Missing
                      </option>
                    )}
                    {src.columns.map((label, i) => (
                      <option value={src.ids[i]} key={i}>
                        {label || "Column " + (i + 1)}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
        </div>
      )}
      {issue ? (
        <p role="alert">{issue}</p>
      ) : !table ? (
        <p>
          Select a unique table on this page. Its first row supplies column
          names.
        </p>
      ) : (
        <>
          {editing && (
            <div className="controls">
              {(["group", "measure"] as const).map((k) => (
                <label key={k}>
                  {k === "group" ? "Group by" : "Measure"}
                  <select
                    value={config[k] ?? ""}
                    onChange={(e) => save({ [k]: e.target.value })}
                  >
                    <option value="">None</option>
                    {table.columns.map((c, i) => (
                      <option key={i} value={table.ids[i]}>
                        {c || "Column " + (i + 1)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <select
                aria-label="Aggregation"
                value={agg}
                onChange={(e) => save({ agg: e.target.value })}
              >
                {["count", "sum", "average", "min", "max"].map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
              <select
                aria-label="Chart"
                value={config.chart ?? "bar"}
                onChange={(e) => save({ chart: e.target.value })}
              >
                {["bar", "line", "pie"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
          )}
          <div className="controls">
            {rows.length} of {table.rows.length} rows
            <button
              onClick={() => {
                setFilters({});
                setSort([]);
              }}
            >
              Reset view
            </button>
            <button
              onClick={() => exportCSV([table.columns, ...rows], "filtered")}
            >
              Export rows
            </button>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {table.columns.map((col, i) => {
                    const id = table.ids[i] || "column-" + i;
                    const f = filters[id] ?? { op: "contains", value: "" };
                    const direction = sort.find((s) => s.id === id)?.direction;
                    return (
                      <th key={i}>
                        <button
                          onClick={() =>
                            setSort([
                              ...sort.filter((s) => s.id !== id),
                              { id, direction: direction === 1 ? -1 : 1 },
                            ])
                          }
                        >
                          {col || i + 1}
                          {direction === 1 ? " ↑" : direction ? " ↓" : ""}
                        </button>
                        <select
                          aria-label={"Compare " + col}
                          value={f.op}
                          onChange={(e) =>
                            setFilters({
                              ...filters,
                              [id]: { ...f, op: e.target.value },
                            })
                          }
                        >
                          {["contains", "equals", "at least", "at most"].map(
                            (o) => (
                              <option key={o}>{o}</option>
                            ),
                          )}
                        </select>
                        {f.op === "equals" ? (
                          <select
                            aria-label={"Filter " + col}
                            value={f.value}
                            onChange={(e) =>
                              setFilters({
                                ...filters,
                                [id]: { ...f, value: e.target.value },
                              })
                            }
                          >
                            <option value="">Any value</option>
                            {Array.from(
                              new Set(
                                [
                                  f.value,
                                  ...table.rows.map((row) => row[i]),
                                ].filter(Boolean),
                              ),
                            )
                              .sort((a, b) =>
                                a.localeCompare(b, undefined, {
                                  numeric: true,
                                }),
                              )
                              .map((v) => (
                                <option key={v}>{v}</option>
                              ))}
                          </select>
                        ) : (
                          <input
                            aria-label={"Filter " + col}
                            placeholder="Filter"
                            value={f.value}
                            onChange={(e) =>
                              setFilters({
                                ...filters,
                                [id]: { ...f, value: e.target.value },
                              })
                            }
                          />
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i}>
                    {row.map((s, j) => (
                      <td key={j}>{s}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {summary.length > 0 && (
            <>
              <div style={{ height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  {config.chart === "line" ? (
                    <LineChart data={summary}>
                      <XAxis dataKey="name" />
                      <YAxis />
                      <Tooltip />
                      <Line dataKey="value" stroke={color} />
                    </LineChart>
                  ) : config.chart === "pie" ? (
                    <PieChart>
                      <Pie data={summary} dataKey="value" nameKey="name" label>
                        {summary.map((_, i) => (
                          <Cell
                            key={i}
                            fill={
                              [
                                "var(--primary-color)",
                                "var(--secondary-color)",
                                "var(--accent-color)",
                              ][i % 3]
                            }
                          />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  ) : (
                    <BarChart data={summary}>
                      <XAxis dataKey="name" />
                      <YAxis />
                      <Tooltip />
                      <Bar dataKey="value" fill={color} />
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
              <div className="controls">
                {summary.map((s) => (
                  <span key={s.name}>
                    {s.name} · {s.value}
                  </span>
                ))}
                <button
                  onClick={() =>
                    exportCSV(
                      [
                        [table.columns[group], agg],
                        ...summary.map((s) => [s.name, String(s.value)]),
                      ],
                      "pivot",
                    )
                  }
                >
                  Export summary
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
