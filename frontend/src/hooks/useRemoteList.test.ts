import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useRemoteList } from "./useRemoteList";

it("ignores late results and retains the last successful list on refresh failure", async () => {
  let resolveOld!: (items: string[]) => void;
  const old = new Promise<string[]>(resolve => { resolveOld = resolve; });
  const load = vi.fn().mockReturnValueOnce(old).mockResolvedValueOnce(["new"]).mockRejectedValueOnce(new Error("offline"));
  const { result, rerender } = renderHook((key: string) => useRemoteList<string>(key, load), { initialProps: "first" });
  await waitFor(() => expect(load).toHaveBeenCalledOnce());
  rerender("second");
  await waitFor(() => expect(result.current.items).toEqual(["new"]));
  await act(async () => resolveOld(["stale"]));
  expect(result.current.items).toEqual(["new"]);
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.failure).toBe(true));
  expect(result.current.items).toEqual(["new"]);
});
