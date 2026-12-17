import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ErrorBoundary } from "./ErrorBoundary";

function BrokenPage(): never {
  throw new Error("Page render failed");
}

it("shows Kollab recovery actions outside the providers and keeps the stack trace expandable", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    render(<ErrorBoundary><BrokenPage /></ErrorBoundary>);
    expect(screen.getByRole("img", { name: "Kollab" })).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
    expect(screen.getByRole("button", { name: "Reload Page" })).toBeEnabled();
    const details = screen.getByRole("button", { name: "Error Details" });
    expect(details).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(details);
    expect(details).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/Page render failed/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Copy Stack Trace" })).toBeVisible();
  } finally {
    log.mockRestore();
  }
});
