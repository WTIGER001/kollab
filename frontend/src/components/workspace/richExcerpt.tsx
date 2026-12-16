import { RangeView, type RangeSelection } from "./RangeView";
import { Preview, type DrawingSelection } from "./Diagram";
import type { ReactNode } from "react";
import type { JSONContent } from "@tiptap/core";
// Render only portable content. Includes and private forms never recurse.
type IncludeOptions = {
  range?: RangeSelection;
  saveRange?: (r: RangeSelection) => void;
  selection?: DrawingSelection;
  save?: (selection: DrawingSelection) => void;
};
function part(n: JSONContent, k: number, options: IncludeOptions): ReactNode {
  const content = n.content?.map((child, i) => part(child, i, options));
  switch (n.type) {
    case "text": {
      let text: ReactNode = n.text;
      for (const m of n.marks ?? []) {
        if (m.type === "bold") text = <strong>{text}</strong>;
        if (m.type === "italic") text = <em>{text}</em>;
        if (m.type === "code") text = <code>{text}</code>;
        if (m.type === "link" && /^https?:\/\//i.test(m.attrs?.href))
          text = (
            <a href={m.attrs?.href} rel="noreferrer">
              {text}
            </a>
          );
      }
      return <span key={k}>{text}</span>;
    }
    case "bulletList":
      return <ul key={k}>{content}</ul>;
    case "orderedList":
      return <ol key={k}>{content}</ol>;
    case "listItem":
      return <li key={k}>{content}</li>;
    case "table":
      return (
        <table key={k}>
          <tbody>{content}</tbody>
        </table>
      );
    case "tableRow":
      return <tr key={k}>{content}</tr>;
    case "tableCell":
    case "tableHeader":
      return <td key={k}>{content}</td>;
    case "hardBreak":
      return <br key={k} />;
    case "heading":
      return <h4 key={k}>{content}</h4>;
    case "macroBlock": {
      if (
        n.attrs?.type === "workbook" &&
        Array.isArray(n.attrs.config?.sheets)
      ) {
        return (
          <RangeView
            key={k}
            sheets={n.attrs.config.sheets}
            initial={options.range}
            save={options.saveRange}
          />
        );
      }
      if (
        n.attrs?.type === "drawio" &&
        typeof n.attrs.config?.xml === "string"
      ) {
        return (
          <Preview
            key={k}
            xml={n.attrs.config.xml}
            initial={options.selection}
            save={options.save}
          />
        );
      }
      return <small key={k}>Open source to view embedded content</small>;
    }
    case "image":
      return <small key={k}>Open source to view embedded content</small>;
    case "inlineStatus":
      return <strong key={k}>{n.attrs?.text}</strong>;
    default:
      return <div key={k}>{content}</div>;
  }
}
export function richExcerpt(
  raw: string,
  id?: string,
  options: IncludeOptions = {},
) {
  try {
    const nodes: JSONContent[] = [];
    function walk(n: JSONContent) {
      if (n.type === "excerpt" && (!id || id === n.attrs?.excerptId))
        nodes.push(n);
      else n.content?.forEach(walk);
    }
    walk(JSON.parse(raw));
    if (id && nodes.length > 1)
      return <span>Duplicate excerpt ID. Select a unique source.</span>;
    return nodes.length ? (
      <div className="scroll">
        {nodes[0].content?.map((n, k) => part(n, k, options))}
      </div>
    ) : null;
  } catch {
    return null;
  }
}
