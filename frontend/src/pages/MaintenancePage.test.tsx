import { fireEvent, screen, render, waitFor } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import MaintenancePage from "./MaintenancePage";
import { request } from "../services/api";
vi.mock("../hooks/queries", () => ({ useAllProjects: () => ({ data: [] }) }));
vi.mock("../services/api", () => ({
  request: vi.fn(),
  fetchRecentDocuments: async () => [
    { id: "a", title: "Install" },
    { id: "b", title: "Upgrade" },
  ],
  fetchVersions: async () => [],
}));
it("previews both pages and clears approval when the proposed edit changes", async () => {
  const writes: string[] = [];
  vi.mocked(request).mockImplementation(async (path, init) => {
    if (!init?.body) return [];
    const body = JSON.parse(String(init.body));
    if (path.endsWith("preview"))
      return {
        set: body.set,
        documentId: body.documentId,
        base: "revision",
        title: body.documentId,
        edits: [{ id: 1, before: "Old", after: "New" }],
        findings: [],
      };
    writes.push(body.documentId);
    return {};
  });
  render(
    <MemoryRouter initialEntries={["/maintenance/replace"]}>
      <QueryClientProvider client={new QueryClient()}>
        <Routes>
          <Route
            path="/maintenance/:view"
            element={<MaintenancePage onNavigate={vi.fn()} />}
          />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByText("Select listed pages"));
  fireEvent.change(screen.getByLabelText("Find"), { target: { value: "Old" } });
  fireEvent.change(screen.getByLabelText("Replace with"), {
    target: { value: "New" },
  });
  fireEvent.click(screen.getByText("Preview changes to 2 pages"));
  await waitFor(() =>
    expect(screen.getAllByLabelText("Proposed text")).toHaveLength(2),
  );
  expect(writes).toEqual([]);
  fireEvent.click(screen.getByText("Select all edits"));
  fireEvent.change(screen.getAllByLabelText("Proposed text")[0], {
    target: { value: "custom" },
  });
  fireEvent.click(screen.getByRole("button", { name: /Apply selected \(1/ }));
  await waitFor(() => expect(writes).toEqual(["b"]));
  expect(await screen.findByText("Applied")).toBeInTheDocument();
});
