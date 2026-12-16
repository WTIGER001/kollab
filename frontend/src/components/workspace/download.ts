export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function csv(rows: string[][]) {
  const escaped = (s: string) =>
    '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"';
  return rows.map((row) => row.map(escaped).join(",")).join("\r\n");
}
export function exportCSV(rows: string[][], name: string) {
  download(
    new Blob([csv(rows)], { type: "text/csv;charset=utf-8" }),
    name + ".csv",
  );
}
