export function pivot(
  rows: string[][],
  group: number,
  measure: number,
  agg: string,
) {
  const groups = new Map<string, number[]>();
  for (const row of rows) {
    const key = row[group] || "(empty)";
    if (!groups.has(key)) groups.set(key, []);
    const value = agg === "count" ? 1 : Number(row[measure]);
    if (Number.isFinite(value) && (agg === "count" || row[measure]?.trim()))
      groups.get(key)!.push(value);
  }
  return [...groups].map(([name, values]) => ({
    name,
    value:
      agg === "min"
        ? values.length
          ? Math.min(...values)
          : 0
        : agg === "max"
          ? values.length
            ? Math.max(...values)
            : 0
          : values.reduce((sum, n) => sum + n, 0) /
            (agg === "average" && values.length ? values.length : 1),
  }));
}
export type Filter = { op: string; value: string };
export function matches(value: string, { op, value: query }: Filter) {
  if (!query) return true;
  if (op === "contains")
    return value.toLowerCase().includes(query.toLowerCase());
  if (op === "equals") return value === query;
  const n = (v: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(v) : v.trim() ? Number(v) : NaN;
  return op === "at least" ? n(value) >= n(query) : n(value) <= n(query);
}

type TableData = { columns: string[]; ids: string[]; rows: string[][] };
// Both sources must belong to the page being rendered. Cap the join before
// materializing duplicate keys so a many-to-many join stays bounded.
export function combine(
  left: TableData,
  right: TableData,
  mode: string,
  leftId?: string,
  rightId?: string,
): TableData {
  const limit = 10000;
  if (mode === "append") {
    if (
      left.columns.length !== right.columns.length ||
      left.columns.some((c, i) => c !== right.columns[i])
    )
      throw Error("Append requires matching headings in the same order.");
    if (left.rows.length + right.rows.length > limit)
      throw Error("Report exceeds 10,000 rows.");
    return { ...left, rows: [...left.rows, ...right.rows] };
  }
  const l = leftId ? left.ids.indexOf(leftId) : 0;
  const r = rightId ? right.ids.indexOf(rightId) : 0;
  if (l < 0 || r < 0)
    throw Error("A join column was removed. Choose a new key.");
  const extras = (row: string[]) =>
    right.columns.flatMap((_, i) => (i === r ? [] : [row[i] ?? ""]));
  const map = new Map<string, string[][]>();
  for (const row of right.rows) {
    if (!row[r]) continue;
    if (!map.has(row[r])) map.set(row[r], []);
    map.get(row[r])!.push(extras(row));
  }
  const rows: string[][] = [];
  for (const row of left.rows) {
    const matches = map.get(row[l]) ?? [extras([])];
    if (rows.length + matches.length > limit)
      throw Error("Report exceeds 10,000 rows.");
    for (const match of matches)
      rows.push([...left.columns.map((_, i) => row[i] ?? ""), ...match]);
  }
  return {
    rows,
    columns: [
      ...left.columns,
      ...extras(right.columns).map((c) => "Joined · " + c),
    ],
    ids: [...left.ids, ...extras(right.ids).map((id) => "right:" + id)],
  };
}
