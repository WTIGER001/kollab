import { safeDrawingLink, finite, convertGliffy } from "./gliffy";
import { useState, useEffect, useRef, useMemo } from "react";
import { download } from "./download";
export type DrawingSelection = { page: string; layer: string };
export function Preview({
  xml,
  initial,
  save,
}: {
  xml: string;
  initial?: DrawingSelection;
  save?: (selection: DrawingSelection) => void;
}) {
  const [page, choose] = useState(initial?.page ?? "");
  const [layer, filter] = useState(initial?.layer ?? "");
  const [zoom, scale] = useState(100);
  const svg = useRef<SVGSVGElement>(null);
  const pages = useMemo(() => {
    const root = new DOMParser().parseFromString(xml, "application/xml");
    const items = Array.from(root.querySelectorAll("diagram"));
    return items.length ? items : [root.documentElement];
  }, [xml]);
  const pageKey = (p: Element, i: number) =>
    p.id || p.getAttribute("name") || "page-" + i;
  const index = page ? pages.findIndex((p, i) => pageKey(p, i) === page) : 0;
  const selected = pages[index] ?? pages[0];
  const compressed =
    selected.children.length === 0 ? (selected.textContent?.trim() ?? "") : "";
  const [expanded, setExpanded] = useState<{ source: string; root: Element }>();
  useEffect(() => {
    if (!compressed) return;
    let active = true;
    async function decode() {
      const data = Uint8Array.from(atob(compressed), (c) => c.charCodeAt(0));
      const reader = new Blob([data])
        .stream()
        .pipeThrough(new DecompressionStream("deflate-raw"))
        .getReader();
      let result = "";
      while (active) {
        const next = await reader.read();
        if (next.done) break;
        result += new TextDecoder().decode(next.value);
        if (result.length > 4 * 1024 * 1024) {
          await reader.cancel();
          return;
        }
      }
      if (active)
        setExpanded({
          source: compressed,
          root: new DOMParser().parseFromString(
            decodeURIComponent(result),
            "application/xml",
          ).documentElement,
        });
      else await reader.cancel();
    }
    decode().catch(() => {});
    return () => {
      active = false;
    };
  }, [compressed]);
  const parsed = expanded?.source === compressed ? expanded.root : selected;
  const layers = Array.from(parsed.querySelectorAll('mxCell[parent="0"]'));
  const controls = (
    <div className="controls">
      {(pages.length > 1 || index < 0) && (
        <label>
          Drawing page
          <select
            value={index < 0 ? "" : pageKey(selected, index)}
            onChange={(e) => {
              choose(e.target.value);
              filter("");
            }}
          >
            {index < 0 && (
              <option disabled value="">
                Choose a page
              </option>
            )}
            {pages.map((p, i) => (
              <option value={pageKey(p, i)} key={i}>
                {p.getAttribute("name") || "Page " + (i + 1)}
              </option>
            ))}
          </select>
        </label>
      )}
      {(layers.length > 1 || layer) && (
        <label>
          Layer
          <select value={layer} onChange={(e) => filter(e.target.value)}>
            <option value="">All layers</option>
            {layers.map((p, i) => (
              <option value={p.id} key={i}>
                {p.getAttribute("value") || "Layer " + (i + 1)}
              </option>
            ))}
          </select>
        </label>
      )}
      {save && (
        <button
          disabled={
            index < 0 || !!(layer && !layers.some((n) => n.id === layer))
          }
          onClick={() => save({ page: pageKey(selected, index), layer })}
        >
          Use this view
        </button>
      )}
      <label>
        Zoom {zoom}%
        <input
          aria-label="Zoom"
          type="range"
          min={50}
          max={400}
          step={25}
          value={zoom}
          onChange={(e) => scale(Number(e.target.value))}
        />
      </label>
      <button
        onClick={() => {
          if (!svg.current) return;
          const copy = svg.current.cloneNode(true) as SVGSVGElement;
          copy.setAttribute("width", "1200");
          copy.removeAttribute("style");
          const styles = getComputedStyle(svg.current);
          const text = new XMLSerializer()
            .serializeToString(copy)
            .replace(/var\((--[a-z-]+)\)/g, (_, name) =>
              styles.getPropertyValue(name),
            );
          download(new Blob([text], { type: "image/svg+xml" }), "preview.svg");
        }}
      >
        Download preview
      </button>
    </div>
  );
  const vertices = Array.from(parsed.querySelectorAll('mxCell[vertex="1"]'))
    .filter((n) => !layer || n.getAttribute("parent") === layer)
    .slice(0, 2000)
    .map((n) => {
      const g = n.querySelector("mxGeometry");
      return {
        id: n.id || n.parentElement?.id,
        link: safeDrawingLink(n.parentElement?.getAttribute("link")),
        x: finite(Number(g?.getAttribute("x"))),
        y: finite(Number(g?.getAttribute("y"))),
        w: finite(Number(g?.getAttribute("width"))),
        h: finite(Number(g?.getAttribute("height"))),
        label: (
          n.getAttribute("value") ?? n.parentElement?.getAttribute("label")
        )?.replace(/<[^>]*>/g, " "),
        style: n.getAttribute("style") ?? "",
      };
    });
  if (index < 0 || !vertices.length)
    return (
      <div className="workspace-block">
        {index < 0 || layer || pages.length > 1 || layers.length > 1
          ? controls
          : null}
        <p>
          Drawing source retained. No local preview available for this
          selection.
        </p>
      </div>
    );
  const positions = new Map(vertices.map((v) => [v.id, v]));
  const x = Math.min(0, ...vertices.map((v) => v.x)),
    y = Math.min(0, ...vertices.map((v) => v.y));
  return (
    <div className="workspace-block">
      {controls}
      <small>Approximate local preview · {vertices.length} shapes</small>
      <div className="scroll">
        <svg
          ref={svg}
          role="img"
          aria-label="Local diagram preview"
          width={zoom + "%"}
          style={{ maxWidth: "none", maxHeight: (440 * zoom) / 100 }}
          viewBox={[
            x - 10,
            y - 10,
            Math.max(...vertices.map((v) => v.x + v.w)) - x + 20,
            Math.max(...vertices.map((v) => v.y + v.h)) - y + 20,
          ].join(" ")}
        >
          {Array.from(parsed.querySelectorAll('mxCell[edge="1"]'))
            .slice(0, 4000)
            .map((e, i) => {
              const a = positions.get(e.getAttribute("source") || ""),
                b = positions.get(e.getAttribute("target") || "");
              return a && b ? (
                <line
                  key={i}
                  x1={a.x + a.w / 2}
                  y1={a.y + a.h / 2}
                  x2={b.x + b.w / 2}
                  y2={b.y + b.h / 2}
                  stroke="var(--text-secondary)"
                />
              ) : null;
            })}
          {vertices.map((v, i) => (
            <g
              key={i}
              transform={"translate(" + v.x + " " + v.y + ")"}
              fill="var(--panel-color)"
              stroke="var(--primary-color)"
            >
              {v.style.includes("ellipse") ? (
                <ellipse cx={v.w / 2} cy={v.h / 2} rx={v.w / 2} ry={v.h / 2} />
              ) : v.style.includes("rhombus") ? (
                <polygon
                  points={[
                    [0, v.h / 2],
                    [v.w / 2, 0],
                    [v.w, v.h / 2],
                    [v.w / 2, v.h],
                  ]
                    .map((p) => p.join(","))
                    .join(" ")}
                />
              ) : (
                <rect width={v.w} height={v.h} />
              )}
              <text
                fill="var(--text-primary)"
                stroke="none"
                textAnchor="middle"
                dominantBaseline="central"
                x={v.w / 2}
                y={v.h / 2}
                fontSize={12}
              >
                {v.link ? (
                  <a
                    href={v.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ textDecoration: "underline" }}
                  >
                    {v.label || v.link}
                  </a>
                ) : (
                  v.label
                )}
              </text>
            </g>
          ))}
          <title>
            {vertices
              .map((v) => v.label)
              .filter(Boolean)
              .join(", ")
              .slice(0, 500) || "Diagram"}
          </title>
        </svg>
      </div>
    </div>
  );
}
export function DiagramFiles({
  source,
  xml,
  editing,
  gliffy,
  conversionIssues,
  save,
}: {
  source?: string;
  xml?: string;
  editing: boolean;
  gliffy: boolean;
  conversionIssues?: string[];
  save: (xml: string, source?: string, issues?: string[]) => void;
}) {
  const [candidate, setCandidate] = useState<{
    base?: string;
    xml: string;
    source?: string;
    issues: string[];
  }>();
  const [error, setError] = useState("");
  const [acknowledged, acknowledge] = useState(false);
  function review(raw: string) {
    acknowledge(false);
    setError("");
    setCandidate(undefined);
    try {
      if (gliffy) {
        setCandidate({ ...convertGliffy(raw), source: raw, base: source });
        return;
      }
      if (
        !["mxfile", "mxGraphModel"].includes(
          new DOMParser().parseFromString(raw, "application/xml")
            .documentElement.tagName,
        )
      )
        throw Error("Expected draw.io XML.");
      setCandidate({ xml: raw, issues: [], base: xml });
    } catch {
      setError(
        "Unsupported source. Keep the original and use an approved conversion tool.",
      );
    }
  }
  return (
    <div className="workspace-block">
      {editing && (
        <label>
          Review {gliffy ? "Gliffy JSON" : "draw.io XML"}
          <input
            type="file"
            accept={gliffy ? ".gliffy,.json" : ".drawio,.xml"}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (f.size > 2 * 1024 * 1024) {
                setError("Maximum size 2 MiB");
                return;
              }
              review(await f.text());
            }}
          />
        </label>
      )}
      <div className="controls">
        {source && (
          <button
            onClick={() => download(new Blob([source]), "original.gliffy")}
          >
            Download Gliffy original
          </button>
        )}
        {xml && (
          <button onClick={() => download(new Blob([xml]), "diagram.drawio")}>
            Download drawing
          </button>
        )}
        {editing && gliffy && source && (
          <button onClick={() => review(source)}>Review conversion</button>
        )}
      </div>
      {Array.isArray(conversionIssues) && conversionIssues.length > 0 && (
        <details>
          <summary>
            Original conversion warnings ({conversionIssues.length})
          </summary>
          {conversionIssues.map((issue, i) => (
            <p key={i}>{String(issue)}</p>
          ))}
        </details>
      )}
      {gliffy && (
        <small>
          Conversion approximates shapes and connectors. Check links, groups,
          layers and labels before accepting.
        </small>
      )}
      {error && <p role="alert">{error}</p>}
      {candidate && editing && (
        <>
          <Preview xml={candidate.xml} />
          {candidate.issues.map((issue, i) => (
            <p key={i}>{issue}</p>
          ))}
          {!!candidate.issues.length && (
            <label>
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => acknowledge(e.target.checked)}
              />
              I reviewed the conversion warnings
            </label>
          )}
          <div className="controls">
            {candidate.base !== (gliffy ? source : xml) && (
              <p role="alert">
                The source has changed. Cancel and review the file again.
              </p>
            )}
            <button
              disabled={
                (!!candidate.issues.length && !acknowledged) ||
                candidate.base !== (gliffy ? source : xml)
              }
              onClick={() => {
                save(
                  candidate.xml,
                  candidate.source,
                  candidate.source ? candidate.issues : undefined,
                );
                setCandidate(undefined);
              }}
            >
              Use reviewed drawing
            </button>
            <button onClick={() => setCandidate(undefined)}>Cancel</button>
          </div>
        </>
      )}
    </div>
  );
}
