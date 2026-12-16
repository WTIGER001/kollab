import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { browserPreferences, useAppStore } from "../store/useAppStore";
import { ProjectPortal } from "./ProjectPortal";

vi.mock("../hooks/queries", () => ({
  useDocuments: (projectId: string, teamId: string) => ({
    data: [{ id: "page", title: "Notes", projectId, teamId, updatedAt: "2026-01-01" }],
  }),
}));

function renderPortal(id = "project") {
  return render(
    <MemoryRouter>
      <ProjectPortal
        team={{ id: "team", name: "Team" }}
        project={{ id, teamId: "team", name: id, abbreviation: id, description: "", logoUrl: "" }}
        navigateTo={vi.fn()}
        onManageMembers={vi.fn()}
      />
    </MemoryRouter>,
  );
}

describe("Project Pages layout", () => {
  afterEach(() => {
    vi.resetAllMocks();
    useAppStore.setState(browserPreferences());
  });

  it("remembers compact list and switching back to grid across portal visits", () => {
    const storage = new Map<string, string>();
    vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => { storage.set(key, value); });

    const first = renderPortal();
    fireEvent.click(screen.getByRole("button", { name: "Compact list" }));
    first.unmount();

    useAppStore.setState(browserPreferences());
    const reopened = renderPortal();
    expect(screen.getByRole("link")).toHaveStyle({ flexDirection: "row" });
    reopened.unmount();

    const second = renderPortal("another-project");
    expect(screen.getByRole("link")).toHaveStyle({ flexDirection: "row" });
    fireEvent.click(screen.getByRole("button", { name: "Grid" }));
    second.unmount();
    useAppStore.setState(browserPreferences());

    renderPortal();
    expect(screen.getByRole("link")).toHaveStyle({ flexDirection: "column" });
    expect(screen.getByRole("button", { name: "Compact list" })).toBeInTheDocument();
  });

  it("still switches layouts when the browser blocks storage", () => {
    const blocked = () => { throw new DOMException("Storage blocked", "SecurityError"); };
    vi.mocked(localStorage.getItem).mockImplementation(blocked);
    vi.mocked(localStorage.setItem).mockImplementation(blocked);

    renderPortal();
    fireEvent.click(screen.getByRole("button", { name: "Compact list" }));
    expect(screen.getByRole("link")).toHaveStyle({ flexDirection: "row" });
  });
});
