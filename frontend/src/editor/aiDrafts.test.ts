import { it, expect } from "vitest";
import { draftNodes } from "./aiDrafts";
it("constructs editable native nodes from plain text only", () => {
  expect(draftNodes("tasks", "Check notes")[0].type).toBe("taskList");
  expect(() => draftNodes("tasks", "Assign to @someone")).toThrow();
  expect(
    draftNodes("diagram", "Gather requirements\nReview")[0].attrs?.config.code,
  ).toContain("S0 --> S1");
  expect(() => draftNodes("diagram", "<script>")).toThrow();
  expect(
    draftNodes("table", "item | goal\n<a> | 10")[0].content?.[1].content?.[0]
      .content?.[0].content?.[0].text,
  ).toBe("<a>");
  expect(() => draftNodes("table", "item | goal\n1")).toThrow();
});
