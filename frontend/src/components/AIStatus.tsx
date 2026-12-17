import { useState } from "react";
import { Button, Typography } from "@mui/material";
import { request } from "../services/api";
interface Status {
  interactive: string;
  checkpoint: string;
  embedding: string;
  source: string;
  usage: Record<string, { requests: number; failures: number; bytes: number }>;
}
export function AIStatus() {
  const [status, setStatus] = useState<Status>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function load(test: boolean) {
    setBusy(true);
    setMessage("");
    setStatus(undefined);
    try {
      setStatus(
        await request("/api/admin/ai/" + (test ? "test" : "status"), {
          method: test ? "POST" : "GET",
        }),
      );
      if (test) setMessage("Provider responded successfully.");
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <Typography color="var(--text-secondary)" variant="body2">
        Save changes first. Testing sends a short sample to the configured
        assistant and may incur a charge.
      </Typography>
      <Button disabled={busy} onClick={() => load(false)}>
        Show routing and usage
      </Button>
      <Button disabled={busy} onClick={() => load(true)}>
        Test saved connection
      </Button>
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
