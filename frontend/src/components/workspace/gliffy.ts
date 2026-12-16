type Shape = {
  id: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  uid?: string;
  children?: Shape[];
  rotation?: number;
  layerId?: number | string;
  links?: { href?: string; url?: string }[];
  graphic?: { Type?: string; Text?: { html?: string } };
  constraints?: {
    startConstraint?: { startPositionConstraint?: { nodeId: number } };
    endConstraint?: { endPositionConstraint?: { nodeId: number } };
  };
};
export function finite(v: unknown, fallback = 0) {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
function label(s: Shape): string {
  return (
    s.graphic?.Text?.html ||
    s.children?.find((c) => c.graphic?.Text)?.graphic?.Text?.html ||
    ""
  )
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
export function safeDrawingLink(value?: string | null) {
  if (!value) return;
  try {
    const url = new URL(value);
    if (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    )
      return url.href;
  } catch {
    return;
  }
}
export function convertGliffy(source: string) {
  const stage = JSON.parse(source)?.stage;
  const input: Shape[] = stage?.objects;
  if (!Array.isArray(input) || !input.length || input.length > 2000)
    throw Error("Expected a Gliffy JSON drawing with 1–2,000 objects.");
  const issues: string[] = [];
  const objects: Shape[] = [];
  let count = 0;
  const visit = (
    items: Shape[],
    x: number,
    y: number,
    depth: number,
    layerId?: number | string,
  ) => {
    for (const s of items) {
      if (++count > 2000 || depth > 24)
        throw Error("Drawing exceeds nesting or object limit.");
      if (s.rotation) issues.push("Rotation omitted for object " + s.id);
      const shape = {
        ...s,
        x: x + finite(s.x),
        y: y + finite(s.y),
        layerId: s.layerId ?? layerId,
      };
      if (
        s.children?.length &&
        (/group/i.test(s.uid ?? "") ||
          s.graphic?.Type === "Group" ||
          (!s.uid && !s.graphic))
      ) {
        issues.push("Flattened group " + s.id + " · check positions and links");
        visit(s.children, shape.x, shape.y, depth + 1, shape.layerId);
      } else {
        if (s.children?.some((child) => !child.graphic?.Text))
          issues.push("Nested details omitted for " + s.id);
        objects.push(shape);
      }
    }
  };
  visit(input, 0, 0, 0);
  const xml = new DOMParser().parseFromString(
    '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel>',
    "application/xml",
  );
  const root = xml.querySelector("root")!;
  const layers = new Map<string, string>();
  if (Array.isArray(stage.layers)) {
    for (const l of stage.layers.slice(0, 2000)) {
      if (l.id == null || layers.has(String(l.id)))
        throw Error("Ambiguous layer IDs.");
      const layer = xml.createElement("mxCell");
      const id = "layer" + layers.size;
      layers.set(String(l.id), id);
      layer.setAttribute("parent", "0");
      layer.setAttribute("id", id);
      layer.setAttribute("value", String(l.name ?? l.id));
      root.appendChild(layer);
      if (l.visible === false)
        issues.push("Hidden layer will be visible · " + String(l.name ?? l.id));
    }
  }
  const ids = new Set(objects.map((s) => s.id));
  let converted = 0;
  if (
    ids.size !== objects.length ||
    objects.some((s) => !Number.isInteger(s.id))
  )
    throw Error("Drawing contains ambiguous object IDs.");
  for (const s of objects) {
    const node = xml.createElement("mxCell");
    for (const [key, val] of Object.entries({
      id: "g" + s.id,
      parent: layers.get(String(s.layerId)) ?? "1",
      value: label(s),
    }))
      node.setAttribute(key, val);
    const geometry = xml.createElement("mxGeometry");
    geometry.setAttribute("as", "geometry");
    if (s.graphic?.Type === "Line" || s.constraints?.startConstraint) {
      const start =
        s.constraints?.startConstraint?.startPositionConstraint?.nodeId;
      const end = s.constraints?.endConstraint?.endPositionConstraint?.nodeId;
      if (start == null || end == null || !ids.has(start) || !ids.has(end)) {
        issues.push("Unmapped connector " + s.id);
        continue;
      }
      node.setAttribute("edge", "1");
      node.setAttribute("source", "g" + start);
      node.setAttribute("target", "g" + end);
      geometry.setAttribute("relative", "1");
    } else {
      node.setAttribute("vertex", "1");
      const kind = s.uid ?? "";
      if (!/rectangle|ellipse|circle|diamond|text/i.test(kind))
        issues.push("Approximate shape " + s.id);
      node.setAttribute(
        "style",
        (/ellipse|circle/i.test(kind)
          ? "ellipse;"
          : /diamond/i.test(kind)
            ? "rhombus;"
            : "") + "html=0;whiteSpace=wrap;",
      );
      for (const [k, v] of Object.entries({
        x: finite(s.x),
        y: finite(s.y),
        width: finite(s.width, 100),
        height: finite(s.height, 60),
      }))
        geometry.setAttribute(k, String(v));
    }
    node.appendChild(geometry);
    if (s.layerId != null && !layers.has(String(s.layerId)))
      issues.push("Unmapped layer for " + s.id);
    const link = safeDrawingLink(s.links?.[0]?.href ?? s.links?.[0]?.url);
    if (s.links?.length && (!link || s.links.length > 1))
      issues.push("Unsupported or extra links omitted for " + s.id);
    if (link) {
      const obj = xml.createElement("object");
      obj.setAttribute("id", node.getAttribute("id")!);
      obj.setAttribute("label", label(s));
      obj.setAttribute("link", link);
      node.removeAttribute("id");
      node.removeAttribute("value");
      obj.appendChild(node);
      root.appendChild(obj);
    } else root.appendChild(node);
    converted++;
  }
  if (!converted) throw Error("No convertible shapes.");
  return { xml: new XMLSerializer().serializeToString(xml), issues };
}
