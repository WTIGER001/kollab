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

async function startReview(mode?: string) {
  render(
    <MemoryRouter initialEntries={["/maintenance/review"]}>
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
  fireEvent.change(screen.getByLabelText("Review instructions"), {
    target: { value: "Review clarity" },
  });
  expect(
    screen.getByRole("radio", { name: "Review and propose fixes" }),
  ).toBeChecked();
  if (mode) fireEvent.click(screen.getByRole("radio", { name: mode }));
  fireEvent.click(screen.getByText("Review 2 pages"));
}

const preview = {
  documentId: "a",
  title: "Install",
  set: "demo",
  findings: [
    {
      id: 1,
      reason: "Explain the prerequisite.",
      severity: "warning",
      passage: "Java",
    },
    {
      id: 2,
      reason: "Is this necessary?",
      severity: "question",
      passage: "Start service",
    },
  ],
  edits: [{ id: 1, before: "Java", after: "Install Java" }],
};

it("tracks completed and failed pages and preserves setup and edit decisions", async () => {
  let reject!: (error: Error) => void;
  vi.mocked(request).mockImplementation(async (_, init) => {
    if (!init?.body) return [];
    const { documentId } = JSON.parse(String(init.body));
    if (documentId === "a") return preview;
    return new Promise((_, fail) => {
      reject = fail;
    });
  });
  await startReview();
  expect(await screen.findByText(/Reviewing Upgrade/)).toBeInTheDocument();
  expect(screen.getByRole("progressbar")).toHaveAttribute("value", "1");
  expect(
    screen.queryByLabelText("Review instructions"),
  ).not.toBeInTheDocument();
  reject(new Error("Page unavailable"));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Page unavailable",
  );
  expect(screen.getByText("1 failed")).toBeInTheDocument();
  expect(screen.getByRole("progressbar")).toHaveAttribute("value", "2");
  expect(
    screen.getByText("Explain the prerequisite.").closest(".finding"),
  ).toContainElement(screen.getByLabelText("Proposed text"));
  fireEvent.click(screen.getByLabelText("Accept passage 1"));
  fireEvent.change(screen.getByLabelText("Filter findings"), {
    target: { value: "question" },
  });
  expect(screen.getByRole("button", { name: /Apply selected/ })).toBeDisabled();
  expect(screen.getByText(/Some selected edits are hidden/)).toBeVisible();
  fireEvent.click(screen.getByText("Back to setup"));
  expect(screen.getByLabelText("Review instructions")).toHaveValue(
    "Review clarity",
  );
  expect(screen.getByText("Review 2 pages")).toBeEnabled();
});

it("stops a review without counting a canceled page as a failure", async () => {
  vi.mocked(request).mockImplementation(async (_, init) => {
    if (!init?.body) return [];
    if (JSON.parse(String(init.body)).documentId === "a") return preview;
    return new Promise((_, reject) =>
      init.signal?.addEventListener("abort", () =>
        reject(new Error("aborted")),
      ),
    );
  });
  await startReview();
  expect(await screen.findByText(/Reviewing Upgrade/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Stop" }));
  expect(await screen.findByText("Review stopped")).toBeVisible();
  expect(screen.getByText("1 unfinished")).toBeVisible();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByText("Explain the prerequisite.")).toBeVisible();
});

it("keeps corrections and additions independently editable at the same passage", async () => {
  const modes: string[] = [];
  const writes: unknown[] = [];
  const addition = {
    id: 1,
    kind: "insertAfter",
    before: "Java",
    after: "## Example\nUse a test environment.",
  };
  vi.mocked(request).mockImplementation(async (path, init) => {
    if (!init?.body) return [];
    const data = JSON.parse(String(init.body));
    if (path.endsWith("/apply")) {
      writes.push(data.edits);
      return {};
    }
    modes.push(data.reviewMode);
    return data.documentId === "a"
      ? { ...preview, edits: [...preview.edits, addition] }
      : {
          ...preview,
          documentId: "b",
          title: "Upgrade",
          edits: [],
          findings: [],
        };
  });
  await startReview();
  await screen.findByText("Review complete");
  expect(modes).toEqual(["fixes", "fixes"]);
  expect(screen.getByText("Insert after this block")).toBeVisible();
  fireEvent.click(screen.getByText("Preview formatting"));
  expect(screen.getByRole("heading", { name: "Example" })).toBeVisible();
  fireEvent.click(screen.getByText("Select all edits"));
  const correction = screen.getByLabelText("Accept passage 1");
  const insert = screen.getByLabelText("Accept addition after passage 1");
  fireEvent.change(screen.getByLabelText("New content"), {
    target: { value: "A clearer example." },
  });
  expect(insert).not.toBeChecked();
  expect(correction).toBeChecked();
  expect(screen.getByLabelText("Proposed text")).toHaveValue("Install Java");
  fireEvent.click(correction);
  fireEvent.click(insert);
  fireEvent.click(
    screen.getByRole("button", { name: "Apply selected (1 page)" }),
  );
  await screen.findByText("Applied");
  expect(writes).toEqual([
    [{ ...addition, after: "A clearer example.", accept: true }],
  ]);
});

it.each([
  ["Review only", "reviewOnly"],
  ["Comprehensive rewrite", "rewrite"],
])("sends %s for all targets", async (label, value) => {
  const modes: string[] = [];
  vi.mocked(request).mockImplementation(async (_, init) => {
    if (!init?.body) return [];
    const data = JSON.parse(String(init.body));
    modes.push(data.reviewMode);
    return {
      ...preview,
      documentId: data.documentId,
      reviewMode: value,
      edits:
        value === "reviewOnly"
          ? []
          : [{ ...preview.edits[0], kind: "rewriteSection" }],
    };
  });
  await startReview(label);
  await screen.findByText("Review complete");
  expect(modes).toEqual([value, value]);
  if (value === "reviewOnly") {
    expect(screen.queryByText("Select all edits")).toBeNull();
    expect(screen.queryByRole("button", { name: /Apply selected/ })).toBeNull();
    expect(screen.getAllByText("Explain the prerequisite.")[0]).toBeVisible();
  } else {
    expect(screen.getAllByLabelText("Rewritten section")[0]).toBeVisible();
  }
  fireEvent.click(screen.getByText("Back to setup"));
  expect(screen.getByRole("radio", { name: label })).toBeChecked();
});
