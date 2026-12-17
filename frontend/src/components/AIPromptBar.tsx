import {drafts,draftNodes,type Draft} from "../editor/aiDrafts";
import React, { useEffect, useState, useRef } from "react";
import {
  Paper,
  Box,
  InputBase,
  IconButton,
  Chip,
  Typography,
  Button,
} from "@mui/material";
import { Sparkles, Send, RotateCcw, Check, Trash2, X } from "lucide-react";
import { generateAIContent } from "../services/api";

interface AIPromptBarProps {
  editor: import("@tiptap/core").Editor;
  draftKind?: Draft;
  open: boolean;
  onClose: () => void;
  documentId?: string | null;
}

type AIStatus = "idle" | "generating" | "completed";

export const AIPromptBar: React.FC<AIPromptBarProps> = ({ editor, open, onClose, documentId,draftKind }) => {
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const [prompt, setPrompt] = useState("");
  const [status, setStatus] = useState<AIStatus>("idle");
  const [errorText, setErrorText] = useState("");

  // Selection caching states
  const [isRefineMode, setIsRefineMode] = useState(false);
  const [originalText, setOriginalText] = useState("");
  const [originalRange, setOriginalRange] = useState<{ from: number; to: number } | null>(null);
  const [preview, setPreview] = useState("");
  const originalDoc = useRef(editor.state.doc);
  const request = useRef(0);

  const updatePosition = React.useCallback(() => {
    if (!editor || !open) return;

    const { selection } = editor.state;
    const { $from } = selection;

    try {
      const rect = editor.view.coordsAtPos($from.pos);
      if (rect) {
        setPosition({
          top: Math.max(12, Math.min(rect.bottom + 8, window.innerHeight * 0.45)),
          // Align near selection center and clamp to screen size
          left: Math.max(16, Math.min(window.innerWidth - 380, rect.left - 20)),
        });
      }
    } catch (e) {
      console.error("Error updating AI prompt bar position", e);
    }
  }, [open, editor]);

  // Run position calculation when menu opens or selection changes
  useEffect(() => {
    if (open) {
      updatePosition();
      setStatus("idle");
      setPrompt(draftKind?drafts[draftKind]:"");
      setErrorText("");

      const { doc, selection: { from, to } } = editor.state;
      originalDoc.current = doc;
      setIsRefineMode(from !== to);
      setOriginalText(doc.textBetween(from, to, "\n"));
      setOriginalRange({ from, to });
      setPreview("");
      editor.on("selectionUpdate", updatePosition);
    }

    return () => {
      request.current++;
      editor.off("selectionUpdate", updatePosition);
    };
  }, [open, editor, updatePosition,draftKind]);

  if (!open || !position) return null;

  const handleStartGeneration = async (customPrompt?: string) => {
    const activePrompt = customPrompt || prompt;
    if (!activePrompt.trim()) return;
    const id = ++request.current;
    setStatus("generating");
    setErrorText("");
    try {
      const { text } = draftKind ? await generateAIContent(activePrompt,documentId||undefined,originalText||undefined,"authoring") : await generateAIContent(activePrompt, documentId || undefined, originalText || undefined);
      if (id !== request.current) return;
      if (!text?.trim()) throw new Error("The assistant returned an empty suggestion.");
      if(draftKind) draftNodes(draftKind,text);
      setPreview(text);
      setStatus("completed");
    } catch (err) {
      if (id !== request.current) return;
      setErrorText(err instanceof Error ? err.message : "Failed to generate content");
      setStatus("idle");
    }
  };

  const handleKeep = () => {
    if (!originalRange || editor.isDestroyed || !editor.isEditable || !editor.state.doc.eq(originalDoc.current)) {
      setErrorText("The page changed. Copy the suggestion or discard it and select the passage again.");
      return;
    }
    const { from, to } = originalRange;
    if(draftKind){
      if(editor.commands.insertContentAt(originalRange,draftNodes(draftKind,preview),{errorOnInvalidContent:true})){editor.commands.focus();onClose()}
      else setErrorText("Could not insert this block here.")
      return
    }
    if (editor.commands.command(({ tr }) => {
      tr.insertText(preview, from, to);
      return true;
    })) {
      editor.commands.focus();
      onClose();
    }
  };

  const handleChipClick = (chipPrompt: string) => {
    setPrompt(chipPrompt);
    handleStartGeneration(chipPrompt);
  };

  return (
    <Paper
      elevation={8}
      sx={{
        position: "fixed", maxHeight: "52vh", overflowY: "auto", maxWidth: "calc(100vw - 32px)",
        top: position.top,
        left: position.left,
        zIndex: 1100,
        width: 360,
        backgroundColor: "var(--panel-color)",
        backdropFilter: "blur(16px)",
        border: "1px solid color-mix(in srgb, var(--primary-color) 20%, transparent)",
        borderRadius: 2,
        boxShadow: "var(--shadow-elevation)",
        p: 1.5,
        display: "flex",
        flexDirection: "column",
        gap: 1.5,
      }}
    >
      {status === "idle" && (
        <>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Sparkles size={14} style={{ color: "var(--accent-purple)" }} />
            <Typography variant="caption" sx={{ fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase", fontSize: "9px" }}>
              {draftKind ? "AI "+draftKind : isRefineMode ? "Refining Selected Text" : "Ask AI Assistant"}
            </Typography>
            <Box sx={{ flex: 1 }} />
            <IconButton aria-label="Close assistant" size="small" onClick={onClose} sx={{ color: "var(--text-secondary)" }}>
              <X size={14} />
            </IconButton>
          </Box>

          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              backgroundColor: "var(--bg-color)",
              border: "1px solid var(--border-color)",
              borderRadius: 1.5,
              px: 1.5,
              py: 0.5,
            }}
          >
            <InputBase
              autoFocus
              fullWidth
              placeholder={isRefineMode ? "Rewrite this section..." : "Ask AI to write anything..."}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleStartGeneration();
                }
                if (e.key === "Escape") {
                  onClose();
                }
              }}
              sx={{ color: "text.primary", fontSize: "12.5px" }}
            />
            <IconButton
              size="small"
              aria-label="Generate suggestion" onClick={() => handleStartGeneration()}
              sx={{ color: "var(--accent-purple)" }}
            >
              <Send size={13} />
            </IconButton>
          </Box>
          <Typography variant="caption" sx={{ color: "var(--text-secondary)", fontSize: "10px" }}>
            This page is included as context. Paste up to three public URLs to include their readable text.
          </Typography>

          {/* Quick Option Chips */}
          {!draftKind && <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
            {isRefineMode ? (
              <>
                <Chip
                  label="Summarize"
                  size="small"
                  onClick={() => handleChipClick("Summarize selection")}
                  sx={{ fontSize: "10px", backgroundColor: "action.hover", color: "text.secondary", "&:hover": { backgroundColor: "color-mix(in srgb, var(--primary-color) 15%, transparent)", color: "primary.light" } }}
                />
                <Chip
                  label="Improve Writing"
                  size="small"
                  onClick={() => handleChipClick("Improve selected text")}
                  sx={{ fontSize: "10px", backgroundColor: "action.hover", color: "text.secondary", "&:hover": { backgroundColor: "color-mix(in srgb, var(--primary-color) 15%, transparent)", color: "primary.light" } }}
                />
                <Chip
                  label="Make Shorter"
                  size="small"
                  onClick={() => handleChipClick("Make selection shorter")}
                  sx={{ fontSize: "10px", backgroundColor: "action.hover", color: "text.secondary", "&:hover": { backgroundColor: "color-mix(in srgb, var(--primary-color) 15%, transparent)", color: "primary.light" } }}
                />
              </>
            ) : (
              <>
                <Chip
                  label="Draft Intro"
                  size="small"
                  onClick={() => handleChipClick("Write a quick introduction")}
                  sx={{ fontSize: "10px", backgroundColor: "action.hover", color: "text.secondary", "&:hover": { backgroundColor: "color-mix(in srgb, var(--primary-color) 15%, transparent)", color: "primary.light" } }}
                />
                <Chip
                  label="Expand Draft"
                  size="small"
                  onClick={() => handleChipClick("Write a longer description")}
                  sx={{ fontSize: "10px", backgroundColor: "action.hover", color: "text.secondary", "&:hover": { backgroundColor: "color-mix(in srgb, var(--primary-color) 15%, transparent)", color: "primary.light" } }}
                />
              </>
            )}
          </Box>}
          {errorText && (
            <Typography variant="caption" sx={{ color: "error.main", fontWeight: 600, mt: 0.5, display: "block" }}>
              {errorText}
            </Typography>
          )}
        </>
      )}

      {status === "generating" && (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, py: 0.5 }}>
          <Sparkles size={15} style={{ color: "var(--accent-purple)" }} className="pulse-animation" />
          <Typography variant="body2" sx={{ color: "text.secondary", fontSize: "12px", fontStyle: "italic" }}>
            AI Assistant is writing...
          </Typography><Button onClick={onClose}>Cancel</Button>
        </Box>
      )}

      {status === "completed" && (
        <Box>
          {isRefineMode && <details><summary>Original passage</summary>{originalText}</details>}
          <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", color: "var(--text-primary)" }}>{preview}</Typography>
          {errorText && <Box role="alert">{errorText}</Box>}
          <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap" }}>
            <Button
              size="small"
              variant="text"
              startIcon={<Check size={11} />}
              onClick={handleKeep}
              sx={{ color: "primary.light", fontSize: "10.5px", textTransform: "none", py: 0.25 }}
            >
              {isRefineMode ? "Replace" : "Insert"}
            </Button>
            <Button
              size="small"
              variant="text"
              startIcon={<RotateCcw size={11} />}
              onClick={() => handleStartGeneration()}
              sx={{ color: "text.secondary", fontSize: "10.5px", textTransform: "none", py: 0.25 }}
            >
              Regen
            </Button>
            <Button
              size="small"
              variant="text"
              startIcon={<Trash2 size={11} />}
              onClick={onClose}
              sx={{ color: "error.light", fontSize: "10.5px", textTransform: "none", py: 0.25 }}
            >
              Discard
            </Button>
          </Box>
        </Box>
      )}
    </Paper>
  );
};
