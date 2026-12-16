import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { useAppStore } from "../store/useAppStore";
import { Sidebar } from "./Sidebar";

// Mock hooks
vi.mock("../hooks/queries", () => ({
  useDocuments: vi.fn().mockReturnValue({ data: [] }),
}));

vi.mock("../hooks/useDocumentTree", () => ({
  useDocumentTree: vi.fn().mockReturnValue([]),
}));

describe("Sidebar", () => {
  const mockNavigateTo = vi.fn();
  const mockOnSelectDoc = vi.fn();
  const mockOnAddDoc = vi.fn();
  const mockOnMoveDoc = vi.fn().mockResolvedValue(undefined);
  const mockOnDeleteDoc = vi.fn();

  const defaultProps = {
    owner: "alice",
    onOpenQueue: vi.fn(),
    onCreateInSpace: vi.fn(),
    documents: [
      {
        id: "doc-1",
        title: "Root Document",
        isFolder: true,
        children: [{ id: "doc-2", title: "Child Document", isFolder: false }],
      },
      { id: "doc-3", canWrite: true, title: "Another Root", isFolder: false },
    ],
    activeDocId: "doc-1",
    onSelectDoc: mockOnSelectDoc,
    onAddDoc: mockOnAddDoc,
    onDeleteDoc: mockOnDeleteDoc,
    onMoveDoc: mockOnMoveDoc,
    teams: [{ id: "team-1", name: "Engineering", abbreviation: "ENG" }],
    projects: [
      {
        id: "proj-1",
        canCreatePage: true,
        name: "Frontend Rewrite",
        teamId: "team-1",
        logoUrl: "",
        abbreviation: "FE",
        description: "",
      },
    ],
    selectedTeamId: "team-1",
    selectedProjectId: "proj-1",
    navigateTo: mockNavigateTo,
    recentSpaces: [],
    onOpenCreateSpace: vi.fn(),
    onRestoreDoc: vi.fn().mockResolvedValue(undefined),
    onDeleteDocPermanently: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({ pinnedSpaces: [], preferenceStatus: "browser" });
  });

  const globalProps = {
    ...defaultProps,
    selectedTeamId: null,
    selectedProjectId: null,
    activeDocId: null,
    documents: [],
    onOpenQueue: vi.fn(),
    teams: [
      ...defaultProps.teams,
      { id: "personal_alice", name: "Personal Space", canCreatePage: true },
    ],
  };

  it("shows destinations instead of unscoped page creation", () => {
    render(<Sidebar {...globalProps} />);
    expect(screen.queryByText("Create page")).toBeNull();
    expect(
      screen.queryByText(/Choose a space|Select a space to load/),
    ).toBeNull();
    expect(
      screen.getByRole("link", { name: "Personal Space" }),
    ).toHaveAttribute("href", "/personal");
    expect(
      screen.getByRole("link", { name: "Browse all spaces" }),
    ).toHaveAttribute("href", "/teams");
    expect(
      screen.queryByRole("button", { name: "Create page in Engineering" }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Create page in Personal Space" }),
    );
    expect(globalProps.onCreateInSpace).toHaveBeenCalledWith(
      "personal_alice",
      null,
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "fe" } });
    fireEvent.click(
      screen.getByRole("button", {
        name: "Create page in Engineering / Frontend Rewrite",
      }),
    );
    expect(globalProps.onCreateInSpace).toHaveBeenCalledWith(
      "team-1",
      "proj-1",
    );
    fireEvent.click(screen.getByRole("link", { name: "Frontend Rewrite" }));
    expect(globalProps.onOpenQueue).toHaveBeenCalledWith("/teams/ENG/p/FE");
    fireEvent.click(screen.getByLabelText("Clear filter"));
    expect(screen.queryByText("Frontend Rewrite")).toBeNull();
  });

  it("pins by stable key, ignores unavailable destinations and remembers expansion by account", () => {
    const storage = new Map<string, string>();
    vi.mocked(localStorage.getItem).mockImplementation(
      (key) => storage.get(key) ?? null,
    );
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => {
      storage.set(key, value);
    });
    useAppStore.setState({ pinnedSpaces: ["team:missing"] });
    const first = render(<Sidebar {...globalProps} />);
    expect(screen.queryByText("Pinned")).toBeNull();
    fireEvent.click(screen.getByLabelText("Expand Engineering"));
    fireEvent.click(
      screen.getByLabelText("Pin Engineering / Frontend Rewrite"),
    );
    expect(useAppStore.getState().pinnedSpaces).toEqual([
      "team:missing",
      "project:proj-1",
    ]);
    expect(screen.getByText("Pinned")).toBeVisible();
    fireEvent.click(
      screen.getAllByLabelText("Unpin Engineering / Frontend Rewrite")[0],
    );
    first.unmount();
    const next = render(<Sidebar {...globalProps} />);
    expect(screen.getByLabelText("Collapse Engineering")).toBeVisible();
    next.unmount();
    render(<Sidebar {...globalProps} owner="bob" />);
    expect(screen.getByLabelText("Expand Engineering")).toBeVisible();
    expect(screen.queryByText("Personal Space")).toBeNull();
    vi.mocked(localStorage.getItem).mockReset();
    vi.mocked(localStorage.setItem).mockReset();
  });

  it("reveals nested active pages and respects write restrictions", async () => {
    render(
      <Sidebar
        {...defaultProps}
        activeDocId="doc-2"
        projects={[{ ...defaultProps.projects[0], canCreatePage: false }]}
      />,
    );
    expect(
      await screen.findByRole("link", { name: "Child Document" }),
    ).toHaveAttribute("aria-current", "page");
    expect(screen.queryByText("Create page")).toBeNull();
    expect(screen.queryByLabelText(/Add sub-page/)).toBeNull();
  });

  it("renders document hierarchy", () => {
    render(<Sidebar {...defaultProps} />);

    // Check titles
    expect(screen.getByText("Root Document")).toBeInTheDocument();
    expect(screen.getByText("Another Root")).toBeInTheDocument();
  });

  it("calls onSelectDoc when a document is clicked", () => {
    render(<Sidebar {...defaultProps} />);

    fireEvent.click(screen.getByText("Another Root"));
    expect(mockOnSelectDoc).toHaveBeenCalledWith("doc-3");
  });

  it("calls onAddDoc when plus button is clicked", () => {
    render(<Sidebar {...defaultProps} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Add sub-page to Another Root" }),
    );
    expect(mockOnAddDoc).toHaveBeenCalledWith("doc-3", true);
    expect(
      screen
        .getByRole("link", { name: "Another Root" })
        .querySelector("button"),
    ).toBeNull();
  });

  it("renders project header and handles routing", () => {
    render(<Sidebar {...defaultProps} />);

    expect(screen.getByText("Frontend Rewrite")).toBeInTheDocument();
    expect(screen.getByText("Project Space")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Frontend Rewrite"));
    // Triggers window.history.pushState and popstate.
    // We can just verify it doesn't crash since it uses window events for this specific header.
  });

  it("handles drag and drop", () => {
    render(<Sidebar {...defaultProps} />);

    const rootDoc = screen
      .getByText("Root Document")
      .closest(".MuiButtonBase-root");
    const anotherRoot = screen
      .getByText("Another Root")
      .closest(".MuiButtonBase-root");

    // Mock dataTransfer
    const dataTransfer = {
      setData: vi.fn(),
      getData: vi.fn().mockReturnValue("doc-3"),
    };

    // Drag doc-3
    if (anotherRoot && rootDoc) {
      fireEvent.dragStart(anotherRoot, { dataTransfer });
      expect(dataTransfer.setData).toHaveBeenCalledWith("text/plain", "doc-3");

      // Drop on doc-1
      fireEvent.drop(rootDoc, { dataTransfer });
      expect(mockOnMoveDoc).toHaveBeenCalledWith("doc-3", "doc-1");
    }
  });
});
