import { fireEvent, render, screen } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { AIUsage } from "./AIUsage";
import { request } from "../services/api";
vi.mock("../services/api", () => ({ request: vi.fn() }));
it("combines usage by capability and saves a separate monthly limit", async () => {
  const row = {
    capability: "Reviews",
    actor: "Alex",
    space: "Guides",
    input: 10000,
    output: 1000,
    estimated: 0,
    requests: 3,
    failures: 1,
    pending: 0,
  };
  const report = {
    month: "2026-10",
    budget: { input: 10, output: 20, limit: 0 },
    rows: [row, { ...row, actor: "Blake" }],
  };
  vi.mocked(request)
    .mockResolvedValueOnce(report)
    .mockResolvedValueOnce({
      ...report,
      budget: { ...report.budget, limit: 50 },
    });
  render(<AIUsage />);
  fireEvent.click(screen.getByText("Usage & spending"));
  expect(await screen.findByText("$0.24 estimated")).toBeVisible();
  expect(screen.getByText("Reviews")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Group by"), {
    target: { value: "actor" },
  });
  expect(screen.getByText("Alex")).toBeVisible();
  expect(screen.getByText("Blake")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Monthly limit in USD"), {
    target: { value: "50" },
  });
  fireEvent.click(screen.getByText("Save budget"));
  expect(await screen.findByText("Workspace budget saved.")).toBeVisible();
  expect(JSON.parse(String(vi.mocked(request).mock.calls[1][1]?.body))).toEqual(
    { input: 10, output: 20, limit: 50 },
  );
  expect(screen.getByRole("progressbar")).toHaveAttribute("max", "50");
});
