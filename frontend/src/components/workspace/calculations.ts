import JSZip from "jszip";
export type Sheet = {
  name: string;
  rows: string[][];
  lists?: Record<string, string[]>;
};
export const newSheet = (name: string): Sheet => ({
  name,
  rows: Array.from({ length: 5 }, () => Array<string>(4).fill("")),
});
export function column(n: number): string {
  return (
    (n >= 26 ? column(Math.floor(n / 26) - 1) : "") +
    String.fromCharCode(65 + (n % 26))
  );
}
export function address(ref: string) {
  const match = /^\$?([A-Z]+)\$?([1-9]\d*)$/i.exec(ref);
  if (!match) throw Error("#REF!");
  return [
    Number(match[2]) - 1,
    [...match[1].toUpperCase()].reduce(
      (n, c) => 26 * n + c.charCodeAt(0) - 64,
      0,
    ) - 1,
  ];
}
// A bounded formula subset. Never pass spreadsheet text to a JS evaluator.
export function evaluator(sheets: Sheet[]) {
  const cache = new Map<string, string>();
  const active = new Set<string>();
  let budget = 100000;
  function cell(sheet: Sheet, row: number, col: number): string {
    const key = JSON.stringify([sheet.name, row, col]);
    if (cache.has(key)) return cache.get(key)!;
    if (active.has(key)) return "#CYCLE!";
    const raw = sheet.rows[row]?.[col];
    if (raw === undefined) return "#REF!";
    if (!raw.startsWith("=")) return raw;
    if (active.size > 80 || raw.length > 1024 || --budget < 0) return "#LIMIT!";
    active.add(key);
    function number(s: string) {
      if (s.startsWith("#")) throw Error(s);
      const n = Number(s);
      if (!Number.isFinite(n)) throw Error("#VALUE!");
      return n;
    }
    function calculate() {
      const re =
        /\s*(?:(SUM|COUNT|AVERAGE|MIN|MAX|ROUND|ABS|COUNTA)\(|(?:'([^']+)'!|([A-Za-z_][\w.]*)!)?(\$?[A-Za-z]+\$?\d+)(?::(\$?[A-Za-z]+\$?\d+))?|(\d*\.?\d+)|([+*/(),-]))/iy;
      const expression = raw.slice(1).trim();
      let pos = 0;
      function atom(): number {
        re.lastIndex = pos;
        const m = re.exec(expression);
        if (!m) throw Error("#UNSUPPORTED!");
        pos = re.lastIndex;
        while (expression[pos] === " ") pos++;
        if (m[7] === "-") return -atom();
        if (m[7] === "(") {
          const v = sum();
          if (expression[pos++] !== ")") throw Error("#VALUE!");
          return v;
        }
        if (m[6]) return number(m[6]);
        const fn = m[1]?.toUpperCase();
        if (fn === "ROUND" || fn === "ABS") {
          const value = sum();
          let result = value;
          if (fn === "ROUND") {
            if (expression[pos++] !== ",") throw Error("#VALUE!");
            const digits = sum();
            if (!Number.isInteger(digits) || Math.abs(digits) > 15)
              throw Error("#VALUE!");
            const factor = 10 ** digits;
            result =
              (Math.sign(value) *
                Math.round((Math.abs(value) + Number.EPSILON) * factor)) /
              factor;
          } else result = Math.abs(value);
          if (expression[pos++] !== ")") throw Error("#VALUE!");
          return result;
        }
        let arg = m;
        if (fn) {
          re.lastIndex = pos;
          const part = re.exec(expression);
          if (!part?.[4]) throw Error("#UNSUPPORTED!");
          arg = part;
          pos = re.lastIndex;
          if (expression[pos++] !== ")") throw Error("#VALUE!");
        }
        if (!arg[4]) throw Error("#UNSUPPORTED!");
        const name = arg[2] || arg[3];
        const target = name
          ? sheets.find((s) => s.name.toLowerCase() === name.toLowerCase())
          : sheet;
        if (!target) throw Error("#REF!");
        const [r, c] = address(arg[4]);
        if (!fn) {
          if (arg[5]) throw Error("#VALUE!");
          return number(cell(target, r, c));
        }
        const [endR, endC] = address(arg[5] || arg[4]);
        if (
          endR < r ||
          endC < c ||
          endR >= target.rows.length ||
          endC >= target.rows[0].length
        )
          throw Error("#REF!");
        const data: number[] = [];
        let filled = 0;
        for (let i = r; i <= endR; i++)
          for (let j = c; j <= endC; j++) {
            if (--budget < 0) throw Error("#LIMIT!");
            const val = cell(target, i, j);
            if (fn === "COUNTA") {
              if (val !== "") filled++;
              continue;
            }
            if (val.startsWith("#")) throw Error(val);
            if (val.trim() && Number.isFinite(Number(val)))
              data.push(Number(val));
          }
        if (fn === "COUNTA") return filled;
        if (fn === "COUNT") return data.length;
        if (fn === "MIN") return data.length ? Math.min(...data) : 0;
        if (fn === "MAX") return data.length ? Math.max(...data) : 0;
        const value = data.reduce((a, b) => a + b, 0);
        if (fn === "AVERAGE" && !data.length) throw Error("#DIV/0!");
        return fn === "AVERAGE" ? value / data.length : value;
      }
      function product() {
        let n = atom();
        while (["*", "/"].includes(expression[pos])) {
          const op = expression[pos++];
          const v = atom();
          if (op === "/" && v === 0) throw Error("#DIV/0!");
          n = op === "*" ? n * v : n / v;
        }
        return n;
      }
      function sum() {
        let n = product();
        while (["+", "-"].includes(expression[pos])) {
          const op = expression[pos++];
          const v = product();
          n = op === "+" ? n + v : n - v;
        }
        return n;
      }
      const result = sum();
      if (pos !== expression.length || !Number.isFinite(result))
        throw Error("#UNSUPPORTED!");
      return String(result);
    }
    let result: string;
    try {
      result = calculate();
    } catch (err) {
      result =
        err instanceof Error && err.message.startsWith("#")
          ? err.message
          : "#VALUE!";
    }
    active.delete(key);
    cache.set(key, result);
    return result;
  }
  return cell;
}
export async function readBook(file: File): Promise<Sheet[]> {
  if (file.size > 4 * 1024 * 1024) throw Error("Workbook exceeds 4 MiB");
  const data = await file.arrayBuffer();

  const archive = await JSZip.loadAsync(data);
  let size = 0;
  for (const part of Object.values(archive.files)) {
    const bytes = (part as unknown as { _data?: { uncompressedSize?: number } })
      ._data?.uncompressedSize;
    if (!part.dir && bytes === undefined)
      throw Error("Cannot verify workbook size");
    size += bytes ?? 0;
    if (size > 16 * 1024 * 1024)
      throw Error("Workbook exceeds 16 MiB expanded");
  }
  const {
    default: { Workbook },
  } = await import("exceljs");
  const book = new Workbook();
  await book.xlsx.load(data);
  let total = 0;
  const sheets = book.worksheets.map((sheet) => {
    const nr = Math.max(1, sheet.rowCount),
      nc = Math.max(1, sheet.columnCount);
    total += nr * nc;
    if (total > 10000 || nc > 100 || nr > 2000)
      throw Error("Limit of 10,000 cells, 100 columns and 2,000 rows");
    const lists: Record<string, string[]> = {};
    return {
      name: sheet.name,
      lists,
      rows: Array.from({ length: nr }, (_, i) =>
        Array.from({ length: nc }, (_, j) => {
          const cell = sheet.getCell(i + 1, j + 1);
          const rule = cell.dataValidation;
          const list = rule?.type === "list" && rule.formulae?.[0];
          if (
            typeof list === "string" &&
            /^"[^"]+"$/.test(list) &&
            list.length <= 255
          )
            lists[cell.address] = list.slice(1, -1).split(",");
          return cell.formula ? "=" + cell.formula : cell.text;
        }),
      ),
    };
  });
  if (!sheets.length) throw Error("No worksheets");
  return sheets;
}
export async function writeBook(sheets: Sheet[]) {
  const {
    default: { Workbook },
  } = await import("exceljs");
  const book = new Workbook();
  const value = evaluator(sheets);
  for (const sheet of sheets) {
    const output = book.addWorksheet(sheet.name);
    sheet.rows.forEach((row, i) =>
      row.forEach((raw, j) => {
        const cell = output.getCell(i + 1, j + 1);
        const opts = sheet.lists?.[cell.address];
        if (
          opts?.length &&
          opts.every((x) => typeof x === "string" && !/[",\r\n]/.test(x))
        )
          cell.dataValidation = {
            type: "list",
            allowBlank: true,
            formulae: ['"' + opts.join(",") + '"'],
          };
        const computed = value(sheet, i, j);
        if (raw.startsWith("=") && !computed.startsWith("#"))
          cell.value = { formula: raw.slice(1), result: Number(computed) };
        else
          cell.value =
            raw !== "" &&
            String(Number(raw)) === raw &&
            Number.isFinite(Number(raw))
              ? Number(raw)
              : raw;
      }),
    );
  }
  return book.xlsx.writeBuffer();
}
