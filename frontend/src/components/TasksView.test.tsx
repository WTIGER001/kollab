import { act, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { savePage } from "../services/api";
import { TasksView } from "./TasksView";

it("refreshes My Tasks when the editor finishes saving a self-mention after navigation", async () => {
  let completeSave!: (response: Response) => void;
  const pendingSave = new Promise<Response>(resolve => { completeSave = resolve; });
  const fetchMock = vi.spyOn(globalThis, "fetch")
    .mockReturnValueOnce(pendingSave)
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json([{
      id: "task", documentId: "page", docTitle: "Launch", teamId: "team",
      content: "Ship @alice", assignee: "alice", completed: false,
    }]));
  try {
    const saving = savePage("page", "Launch", "{}");
    render(<TasksView username="alice" onNavigate={vi.fn()} />);
    expect(await screen.findByText("No Tasks Assigned")).toBeInTheDocument();
    await act(async () => {
      completeSave(Response.json({ id: "page" }));
      await saving;
    });
    expect(await screen.findByText("Ship")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(expect.stringContaining("/api/tasks?username=alice"), expect.anything());
  } finally {
    fetchMock.mockRestore();
  }
});
