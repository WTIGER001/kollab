import type { JSONContent } from "@tiptap/core";

export const drafts = {
  summary: "Summarize the most important points.",
  question:
    "Answer the user's question from this page. State any missing evidence.",
  review: "Write review notes about gaps and possible contradictions.",
  report:
    "Draft a project status report with accomplishments, next steps and blockers.",
  decisions: "Summarize decisions, their rationale and unresolved questions.",
  risks: "List risks and suggested mitigations.",
  glossary: "Explain the terms and acronyms used here.",
  faq: "Draft frequently asked questions and answers.",
  changelog: "Draft release notes from the changes explicitly described here.",
  diagram:
    "Describe the process in order. Output one short plain step name per line. No numbering or markup.",
  comparison:
    "Compare the alternatives. Return a pipe-separated table with column headers on the first line. No separator row.",
  insights: "Identify trends and uncertainties in the supplied data.",
  tasks:
    "Extract commitments. Return one unassigned task per line without bullets, names, dates, mentions or checkboxes.",
  table:
    "Organize the supplied information in a pipe-separated table with column headers on the first line. No separator row.",
  minutes:
    "Turn these meeting notes into minutes, decisions and follow-up questions.",
  transform:
    "Restructure the supplied notes for the requested audience using headings starting with ## and short paragraphs.",
};
export type Draft = keyof typeof drafts;
const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: text ? [{ type: "text", text }] : [],
});

// Construct ordinary schema nodes from bounded plain text. The provider
// cannot select node types, inject HTML, or supply markup for the renderer.
export function draftNodes(kind: Draft, text: string): JSONContent[] {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (!lines.length || lines.length > 150 || text.length > 32000)
    throw Error("Request a shorter, nonempty draft.");
  if (kind === "tasks") {
    if (lines.some((line) => /@|\/\/|\d{4}-\d\d-\d\d/.test(line)))
      throw Error("Request tasks without assignments or dates.");
    return [
      {
        type: "taskList",
        content: lines.map((t) => ({
          type: "taskItem",
          attrs: { checked: false },
          content: [paragraph(t)],
        })),
      },
    ];
  }
  if (kind === "table" || kind === "comparison") {
    const rows = lines.map((line) =>
      line
        .replace(/^\||\|$/g, "")
        .split("|")
        .map((s) => s.trim()),
    );
    if (
      rows[0].length < 2 ||
      rows[0].length > 16 ||
      rows.some((row) => row.length !== rows[0].length)
    )
      throw Error("Ask for rows with matching columns separated by pipes.");
    return [
      {
        type: "table",
        content: rows.map((cells, i) => ({
          type: "tableRow",
          content: cells.map((t) => ({
            type: i ? "tableCell" : "tableHeader",
            content: [paragraph(t)],
          })),
        })),
      },
    ];
  }
  if (kind === "diagram") {
    if (
      lines.length > 30 ||
      lines.some((t) => !/^([\p{L}\p{N} ,._()-]){1,100}$/u.test(t))
    )
      throw Error("Use up to 30 short step names with no markup.");
    const code =
      "flowchart TD\n" +
      lines
        .map(
          (t, i) =>
            (i ? "S" + (i - 1) + " --> " : "") + "S" + i + '["' + t + '"]',
        )
        .join("\n");
    return [
      {
        type: "macroBlock",
        attrs: { type: "mermaid", config: { code, svg: "" } },
      },
    ];
  }
  return lines.map((t) =>
    t.startsWith("## ")
      ? { ...paragraph(t.slice(3)), type: "heading", attrs: { level: 2 } }
      : paragraph(t),
  );
}
