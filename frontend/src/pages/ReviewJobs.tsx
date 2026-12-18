import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { request } from "../services/api";
import { reviewModeName, type ReviewMode } from "./reviewModes";

interface Job {
  id: string;
  status: "queued" | "paused" | "finished";
  done: number;
  failed: number;
  pending: number;
  created: string;
  errors: string[];
  mode: ReviewMode;
  unread: boolean;
}

export function ReviewJobs({ open }: { open: (id: string) => Promise<void> }) {
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [failure, setFailure] = useState("");
  const jobs = useQuery<Job[]>({
    queryKey: ["review-jobs"],
    queryFn: () => request("/api/maintenance/jobs"),
    refetchInterval: (q) =>
      q.state.data?.some((x) => x.status === "queued") ? 3000 : false,
    gcTime: 0,
  });
  async function act(job: Job, action: string) {
    setBusy(true);
    setFailure("");
    try {
      if (action === "open") {
        await open(job.id);
        if (!job.unread) return;
        action = "read";
      }
      await request("/api/maintenance/jobs", {
        method: "POST",
        body: JSON.stringify({ action, id: job.id }),
      });
      await cache.invalidateQueries({ queryKey: ["review-jobs"] });
      window.dispatchEvent(new Event("kollab:review-jobs"));
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Unable to update job.");
    } finally {
      setBusy(false);
    }
  }
  if (jobs.isError)
    return (
      <button onClick={() => jobs.refetch()}>
        Retry loading background reviews
      </button>
    );
  if (!jobs.data?.length) return null;
  const active = jobs.data.filter(
    (j) => j.status !== "finished" || j.unread || j.failed > 0,
  );
  return (
    <section className="review-results">
      <h2>Background reviews</h2>
      <p>
        Reviews continue after you leave. Pausing takes effect after the current
        page. Nothing is applied automatically.
      </p>
      {failure && <div role="alert">{failure}</div>}
      {active.length < jobs.data.length && (
        <button onClick={() => setShowAll(!showAll)}>
          {showAll
            ? "Hide completed reviews"
            : "Show completed reviews (" +
              (jobs.data.length - active.length) +
              ")"}
        </button>
      )}
      {(showAll ? jobs.data : active).map((j) => {
        const total = j.done + j.failed + j.pending;
        return (
          <article key={j.id}>
            <div className="row">
              <strong>
                {reviewModeName(j.mode)} · {j.id.slice(0, 8)}
              </strong>
              <span className="push finding-level">
                {j.status === "paused"
                  ? "Paused"
                  : j.status === "queued"
                    ? "In progress"
                    : j.unread
                      ? "New results"
                      : "Finished"}
              </span>
            </div>
            <progress
              aria-label="Background pages processed"
              max={total}
              value={j.done + j.failed}
            />
            <div className="row">
              <span>
                {j.done} of {total} reviewed · {j.failed} failed
              </span>
              <span className="push">
                {new Date(j.created).toLocaleString()}
              </span>
            </div>
            {j.errors.map((msg) => (
              <p key={msg}>{msg}</p>
            ))}
            <div className="row">
              {j.status !== "finished" && (
                <button
                  disabled={busy}
                  onClick={() =>
                    act(j, j.status === "paused" ? "resume" : "pause")
                  }
                >
                  {j.status === "paused" ? "Resume" : "Pause"}
                </button>
              )}
              {j.status === "finished" && j.failed > 0 && (
                <button disabled={busy} onClick={() => act(j, "retry")}>
                  Retry failed pages
                </button>
              )}
              {j.done > 0 && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => act(j, "open")}
                >
                  Review results
                </button>
              )}
              {j.unread && (
                <button disabled={busy} onClick={() => act(j, "read")}>
                  Mark read
                </button>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}
