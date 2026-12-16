import { expect, it } from "vitest";
import { resolveProject } from "./projectScope";

it("resolves a repeated abbreviation in the correct team and rejects mismatched pairs", () => {
  const projects = [
    { id: "checkout", teamId: "design", abbreviation: "MC" },
    { id: "migration", teamId: "platform", abbreviation: "MC" },
  ];
  expect(resolveProject(projects, "platform", "MC")?.id).toBe("migration");
  expect(resolveProject(projects, "design", "MC")?.id).toBe("checkout");
  expect(resolveProject(projects, "design", "migration")).toBeUndefined();
  expect(resolveProject(projects, undefined, "MC")).toBeUndefined();
});
