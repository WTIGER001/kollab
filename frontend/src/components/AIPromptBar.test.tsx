import { fireEvent, render, screen } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AIPromptBar } from "./AIPromptBar";
import { generateAIContent } from "../services/api";

vi.mock("../services/api", () => ({ generateAIContent: vi.fn() }));

describe("Assistant previews", () => {
  let editor: Editor;
  const close = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    editor = new Editor({ extensions: [StarterKit], content: "<h2>Plan</h2><p><b>Next</b> steps</p>" });
    vi.spyOn(editor.view, "coordsAtPos").mockReturnValue({ top: 0, bottom: 10, left: 20, right: 20 });
    editor.commands.setTextSelection({ from: 1, to: 11 });
    render(<AIPromptBar open editor={editor} documentId="page" onClose={close} />);
  });

  afterEach(() => editor.destroy());

  it("retains the structured selection after failure, regeneration and discard", async () => {
    const initial = editor.getJSON();
    vi.mocked(generateAIContent).mockRejectedValueOnce(new Error("Unavailable")).mockResolvedValue({ text: "Draft" });
    fireEvent.click(screen.getByText("Make Shorter"));
    expect(await screen.findByText("Unavailable")).toBeInTheDocument();
    expect(generateAIContent).toHaveBeenCalledWith("Make selection shorter", "page", "Plan\nNext");
    expect(editor.getJSON()).toEqual(initial);
    fireEvent.click(screen.getByText("Make Shorter"));
    fireEvent.click(await screen.findByText("Regenerate"));
    fireEvent.click(await screen.findByText("Discard"));
    expect(close).toHaveBeenCalledOnce();
    expect(editor.getJSON()).toEqual(initial);
  });

  it("blocks replacement after another edit", async () => {
    vi.mocked(generateAIContent).mockResolvedValue({ text: "Suggestion" });
    fireEvent.click(screen.getByText("Improve Writing"));
    const replace = await screen.findByText("Replace");
    editor.commands.insertContentAt(1, "Updated ");
    const changed = editor.getJSON();
    fireEvent.click(replace);
    expect(await screen.findByRole("alert")).toHaveTextContent("page changed");
    expect(editor.getJSON()).toEqual(changed);
  });

  it("inserts literal text only when accepted", async () => {
    vi.mocked(generateAIContent).mockResolvedValue({ text: "<b>Suggestion</b>" });
    fireEvent.click(screen.getByText("Summarize"));
    const replace = await screen.findByText("Replace");
    expect(editor.getText()).toContain("Next steps");
    fireEvent.click(replace);
    expect(editor.getText()).toContain("<b>Suggestion</b> steps");
  });
});
