import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionContext } from "../auth/SessionContext";
import { fetchAvatar, saveAvatar } from "../services/api";
import { ProfileAvatar } from "./ProfileAvatar";
import { UserAvatar } from "./UserAvatar";

vi.mock("../services/api", () => ({ fetchAvatar: vi.fn(), saveAvatar: vi.fn() }));

const user = { id: "one", username: "alice", displayName: "Alice Smith", email: "", isActive: true, isAdmin: false };
const button = (name: string) => screen.getByRole("button", { name });
const select = (file: File) => fireEvent.change(screen.getByLabelText("Avatar image"), { target: { files: [file] } });
const photo = new File(["photo"], "avatar.jpg", { type: "image/jpeg" });

function openProfile() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  return render(
    <QueryClientProvider client={client}>
      <SessionContext.Provider value={{ token: "mock-jwt-token", user, logout: vi.fn() }}>
        <ProfileAvatar displayName={user.displayName} username={user.username} userId={user.id} personalPagesCount={1} />
        <UserAvatar displayName={user.displayName} userId={user.id} alt="Account menu" />
        <UserAvatar displayName={user.displayName} userId="two" alt="Different account" />
      </SessionContext.Provider>
    </QueryClientProvider>
  );
}

describe("profile avatar", () => {
  const bitmap = { width: 480, height: 320, close: vi.fn() };
  const drawImage = vi.fn();

  beforeEach(() => {
    vi.mocked(fetchAvatar).mockResolvedValue(null);
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(bitmap));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,cHJldmlldw==");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetAllMocks();
  });

  it("previews a centered crop, supports cancel, then shares the saved image only by ID", async () => {
    let stored: string | null = null;
    vi.mocked(fetchAvatar).mockImplementation(async id => id === user.id ? stored : null);
    vi.mocked(saveAvatar).mockImplementation(async png => (stored = png ? "c2F2ZWQ=" : null));
    const view = openProfile();
    select(photo);
    expect(await screen.findByAltText("Avatar preview")).toHaveAttribute("src", "data:image/png;base64,cHJldmlldw==");
    expect(drawImage).toHaveBeenCalledWith(bitmap, 80, 0, 320, 320, 0, 0, 192, 192);
    expect(bitmap.close).toHaveBeenCalled();
    expect(screen.queryByAltText("Account menu")).toBeNull();
    fireEvent.click(button("Cancel"));
    expect(saveAvatar).not.toHaveBeenCalled();
    expect(screen.queryByAltText("Avatar preview")).toBeNull();

    select(photo);
    fireEvent.click(await screen.findByRole("button", { name: "Save avatar" }));
    expect(await screen.findByAltText("Account menu")).toHaveAttribute("src", "data:image/png;base64,c2F2ZWQ=");
    expect(saveAvatar).toHaveBeenCalledWith("cHJldmlldw==");
    expect(screen.queryByAltText("Different account")).toBeNull();
    view.unmount();
    openProfile();
    fireEvent.click(await screen.findByRole("button", { name: "Remove avatar" }));
    expect(screen.queryByAltText("Avatar preview")).toBeNull();
    expect(screen.getByAltText("Account menu")).toBeInTheDocument();
    fireEvent.click(button("Save avatar"));
    await waitFor(() => expect(screen.queryByAltText("Account menu")).toBeNull());
    expect(saveAvatar).toHaveBeenLastCalledWith(null);
    expect(screen.getAllByText("AS")).toHaveLength(3);
  });

  it("rejects invalid, oversized and unreadable files before upload", async () => {
    openProfile();
    select(new File(["bad"], "bad.svg", { type: "image/svg+xml" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("PNG, JPEG or WebP");
    select(new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.png", { type: "image/png" }));
    await screen.findByText(/no larger than 5 MB/);
    expect(createImageBitmap).not.toHaveBeenCalled();
    vi.mocked(createImageBitmap).mockRejectedValueOnce(new Error("invalid"));
    select(photo);
    await screen.findByText(/Could not read/);
    expect(saveAvatar).not.toHaveBeenCalled();
  });

  it("keeps the old avatar and lets the user retry after a failed save", async () => {
    vi.mocked(fetchAvatar).mockImplementation(async id => id === user.id ? "b2xk" : null);
    vi.mocked(saveAvatar).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce("bmV3");
    openProfile();
    await screen.findByRole("button", { name: "Change avatar" });
    select(photo);
    fireEvent.click(await screen.findByRole("button", { name: "Save avatar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save");
    expect(screen.getByAltText("Account menu")).toHaveAttribute("src", "data:image/png;base64,b2xk");
    fireEvent.click(button("Save avatar"));
    await waitFor(() => expect(screen.getByAltText("Account menu")).toHaveAttribute("src", "data:image/png;base64,bmV3"));
  });
});
