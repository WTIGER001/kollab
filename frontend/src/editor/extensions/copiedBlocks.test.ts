import { describe, it, expect } from "vitest";
import { Schema, Slice, Fragment } from "@tiptap/pm/model";
import { repairCopies } from "./copiedBlocks";

describe("copied blocks", () => {
  const schema = new Schema({
    nodes: {
      doc: { content: "tabItem*" },
      text: {},
      tabItem: { attrs: { tabId: {} }, content: "excerpt*" },
      excerpt: { attrs: { name: {}, excerptId: {} }, content: "text*" },
    },
  });
  const panel = schema.node(
    "tabItem",
    { tabId: "one" },
    schema.node(
      "excerpt",
      { name: "Test", excerptId: "source" },
      schema.text("Body"),
    ),
  );
  const slice = new Slice(Fragment.from(panel), 0, 0);
  it("repairs colliding nested IDs and names without touching the original", () => {
    const doc = schema.node("doc", null, panel);
    const copy = repairCopies(doc, slice).content.firstChild!;
    expect(copy.attrs.tabId).not.toBe("one");
    expect(copy.child(0).attrs.excerptId).not.toBe("source");
    expect(copy.child(0).attrs.name).toBe("Test (2)");
    expect(copy.textContent).toBe("Body");
    expect(doc.child(0).child(0).attrs.name).toBe("Test");
  });
  it("keeps moved IDs and disambiguates repeated copies within one paste", () => {
    const doc = schema.node("doc");
    expect(repairCopies(doc, slice)).toBe(slice);
    const items = repairCopies(
      doc,
      new Slice(Fragment.fromArray([panel, panel, panel]), 0, 0),
    ).content;
    expect(items.child(2).child(0).attrs.name).toBe("Test (3)");
  });
});
