import { Fragment, Slice, type Node } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";

export function excerptNames(doc: Node, skip?: number) {
  const names = new Set<string>();
  doc.descendants((node, pos) => {
    if (node.type.name === "excerpt" && pos !== skip && node.attrs.name)
      names.add(String(node.attrs.name).trim().toLowerCase());
  });
  return names;
}

// Keep the source identity when cutting and moving an excerpt. Give pasted
// duplicates a new identity, keeping consumers attached to the original.
export function repairCopies(doc: Node, slice: Slice) {
  const used = new Set<string>();
  const names = excerptNames(doc);
  const key = (node: Node) =>
    node.type.name === "excerpt"
      ? "excerptId"
      : node.type.name === "tabItem"
        ? "tabId"
        : "";
  doc.descendants((n) => {
    const id = key(n);
    if (id && n.attrs[id]) used.add(n.attrs[id]);
  });
  let changed = false;
  function rebuild(fragment: Fragment): Fragment {
    const children: Node[] = [];
    fragment.forEach((n) => {
      const id = key(n);
      const attrs = { ...n.attrs };
      if (id) {
        if (!attrs[id] || used.has(attrs[id])) {
          attrs[id] = crypto.randomUUID();
          changed = true;
        }
        used.add(attrs[id]);
        if (id === "excerptId" && attrs.name) {
          const base = String(attrs.name).trim();
          let name = base,
            i = 2;
          while (names.has(name.toLowerCase())) name = base + " (" + i++ + ")";
          if (name !== attrs.name) {
            attrs.name = name;
            changed = true;
          }
          names.add(name.toLowerCase());
        }
      }
      children.push(
        n.isText ? n : n.type.create(attrs, rebuild(n.content), n.marks),
      );
    });
    return Fragment.fromArray(children);
  }
  const content = rebuild(slice.content);
  return changed ? new Slice(content, slice.openStart, slice.openEnd) : slice;
}

export const copiedBlocks = new Plugin({
  props: {
    handlePaste(view, _event, slice) {
      const fixed = repairCopies(view.state.doc, slice);
      if (fixed === slice) return false;
      view.dispatch(
        view.state.tr
          .replaceSelection(fixed)
          .scrollIntoView()
          .setMeta("paste", true)
          .setMeta("uiEvent", "paste"),
      );
      return true;
    },
  },
});
