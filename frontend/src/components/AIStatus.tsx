import { useState } from "react";
import { Button, Typography } from "@mui/material";
import { CircleCheck, CircleQuestionMark, KeyRound } from "lucide-react";
import { request, type SystemSettings } from "../services/api";

export function OpenAIKeyBadge({
  settings,
}: {
  settings: SystemSettings | null;
}) {
  const configured = settings?.openaiApiKeyConfigured;
  const Icon = !settings
    ? CircleQuestionMark
    : configured
      ? CircleCheck
      : KeyRound;
  const label = !settings
    ? "Checking key status…"
    : !configured
      ? "No OpenAI key"
      : settings.openaiKeySource === "environment"
        ? "OpenAI key configured · Environment"
        : settings.openaiKeySource === "saved"
          ? "OpenAI key configured · Saved"
          : "OpenAI key configured";
  return (
    <span
      role="status"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px",
        fontSize: 13,
        fontWeight: 600,
        color: "var(--text-primary)",
        background: configured
          ? "color-mix(in srgb, var(--primary-color) 12%, var(--panel-color))"
          : "var(--panel-color)",
        border: "var(--border-width) var(--border-style) var(--border-color)",
        borderRadius: "var(--border-radius-button)",
      }}
    >
      <Icon aria-hidden="true" size={16} style={{ flexShrink: 0 }} />
      {label}
    </span>
  );
}

interface Status {
  interactive: string;
  checkpoint: string;
  embedding: string;
  source: string;
  usage: Record<string, { requests: number; failures: number; bytes: number }>;
}
interface AIStatusProps {
  ready: boolean;
  configured: boolean;
  policy: string;
}

export function AIStatus({ ready, configured, policy }: AIStatusProps) {
  const openAI = configured && policy === "";
  const disabled = policy === "disabled";
  const [status, setStatus] = useState<Status>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function load(test: boolean) {
    setBusy(true);
    setMessage("");
    setStatus(undefined);
    try {
      setStatus(
        await request(
          "/api/admin/ai/" +
            (test ? (openAI ? "test?provider=openai" : "test") : "status"),
          {
            method: test ? "POST" : "GET",
          },
        ),
      );
      if (test)
        setMessage(
          openAI
            ? "OpenAI connection successful."
            : "Provider responded successfully.",
        );
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Unable to check the connection.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <Typography color="var(--text-secondary)" variant="body2">
        {!ready
          ? "Save changes before testing the connection."
          : disabled
            ? "AI processing is disabled."
            : policy === "local"
              ? "Local mode uses Ollama. OpenAI is inactive."
              : !configured
                ? "OpenAI needs a saved or environment key. Show routing to check other providers."
                : "Testing sends a short sample to the saved OpenAI endpoint and may incur a charge."}
      </Typography>
      <Button disabled={busy} onClick={() => load(false)}>
        Show routing and usage
      </Button>
      <Button disabled={busy || !ready || !openAI} onClick={() => load(true)}>
        Test OpenAI connection
      </Button>
      {status && !openAI && !disabled && (
        <Button disabled={busy || !ready} onClick={() => load(true)}>
          Test active provider · {status.interactive}
        </Button>
      )}
      <div role="status">{busy ? "Checking…" : message}</div>
      {status && (
        <div
          style={{
            fontSize: 14,
            lineHeight: 1.7,
            color: "var(--text-primary)",
          }}
        >
          <div>
            Assistant and workspace · {status.interactive} ({status.source})
          </div>
          <div>Checkpoint summaries · {status.checkpoint}</div>
          <div>Search and indexing · {status.embedding}</div>
          <strong>Requests since this API replica started</strong>
          {Object.entries(status.usage).map(([feature, v]) => (
            <div key={feature}>
              {feature} · {v.requests} requests · {v.failures} failed ·{" "}
              {v.bytes.toLocaleString()} input bytes
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
