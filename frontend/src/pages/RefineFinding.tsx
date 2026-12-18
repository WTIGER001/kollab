import { useState } from "react";
import type { Item } from "./ReviewResults";

export function RefineFinding({
  item,
  id,
  question,
  disabled,
  working,
  submit,
}: {
  item: Item;
  id: number;
  question: boolean;
  disabled: boolean;
  working: boolean;
  submit: (p: Item, id: number, feedback: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const answer = question && item.reviewMode !== "reviewOnly";
  async function run(feedback: string) {
    setError("");
    setDone(false);
    try {
      await submit(item, id, feedback);
      setText("");
      setOpen(false);
      setDone(true);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to revise this finding.",
      );
    }
  }
  return (
    <>
      {open ? (
        <div className="refine-box stack">
          <label>
            {answer ? "Your answer" : "What should change?"}
            <textarea
              autoFocus
              maxLength={4000}
              value={text}
              disabled={working}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                answer
                  ? "Add the missing details to use in the draft."
                  : "Keep the steps and shorten the introduction."
              }
            />
          </label>
          <p>
            Revises just this finding. Any previous proposal for this passage
            will be replaced and need your approval again.
          </p>
          <div className="row">
            <button
              className="primary"
              disabled={disabled || !text.trim()}
              onClick={() => run(text.trim())}
            >
              {answer ? "Draft from answer" : "Revise finding"}
            </button>
            <button disabled={working} onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <button
            disabled={disabled}
            onClick={() => {
              setOpen(true);
              setDone(false);
            }}
          >
            {answer ? "Answer question" : "Refine with AI"}
          </button>
          <button
            disabled={disabled}
            title="Replace this finding and its drafts with another suggestion"
            onClick={() => run("")}
          >
            Regenerate
          </button>
        </>
      )}
      {working && <span role="status">Revising passage {id}…</span>}
      {error && <span role="alert">{error}</span>}
      {done && <span role="status">Revised · Check the new suggestion</span>}
    </>
  );
}
