import { useState } from "react";
import { request } from "../services/api";
import "../pages/maintenance.css";

type Budget = { input: number; output: number; limit: number };
type Dimension = "capability" | "space" | "actor";
type Row = Record<Dimension, string> & {
  input: number;
  output: number;
  requests: number;
  estimated: number;
  failures: number;
  pending: number;
};
type Report = { month: string; budget: Budget; rows: Row[] };

const usd = (amount: number) =>
  amount > 0 && amount < 0.0001
    ? "< $0.0001"
    : amount.toLocaleString(undefined, {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 4,
      });
const fields = {
  input: "Input USD per million tokens",
  output: "Output USD per million tokens",
  limit: "Monthly limit in USD",
};

export function AIUsage() {
  const [data, setData] = useState<Report>();
  const [rates, setRates] = useState<Budget>();
  const [dimension, setDimension] = useState<Dimension>("capability");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  async function load(save = false) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const res: Report = await request(
        "/api/admin/ai/usage?month=" + month,
        save ? { method: "POST", body: JSON.stringify(rates) } : {},
      );
      if (!res.budget) throw Error("Usage report unavailable.");
      setData(res);
      setRates(res.budget);
      if (save) setMessage("Workspace budget saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load usage.");
    } finally {
      setBusy(false);
    }
  }
  const rows = new Map<string, Row>();
  const sum = {
    input: 0,
    output: 0,
    requests: 0,
    estimated: 0,
    failures: 0,
    pending: 0,
  };
  for (const row of data?.rows ?? []) {
    const key = row[dimension];
    const group = rows.get(key) ?? {
      ...row,
      input: 0,
      output: 0,
      requests: 0,
      estimated: 0,
      failures: 0,
      pending: 0,
    };
    for (const field of Object.keys(sum) as (keyof typeof sum)[]) {
      sum[field] += row[field];
      group[field] += row[field];
    }
    rows.set(key, group);
  }
  const b = data?.budget;
  const cost = (row: typeof sum) =>
    b ? (b.input * row.input + b.output * row.output) / 1e6 : 0;
  const priced = !!b?.input && !!b?.output;
  const changed =
    !!rates &&
    !!b &&
    Object.keys(fields).some(
      (k) => rates[k as keyof Budget] !== b[k as keyof Budget],
    );
  return (
    <div className="maintenance usage">
      <section>
        <details
          onToggle={(e) => {
            if (e.currentTarget.open && !data && !busy) void load();
          }}
        >
          <summary>Usage & spending</summary>
          <div className="stack">
            <div className="row">
              <label>
                Month (UTC)
                <input
                  type="month"
                  disabled={busy || changed}
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                />
              </label>
              <button
                disabled={busy || !month || changed}
                onClick={() => load()}
              >
                Load month
              </button>
            </div>
            {busy && <p role="status">Updating usage…</p>}
            {error && <p role="alert">{error}</p>}
            {data && b && rates && (
              <>
                <h2>
                  {data.month} · {sum.requests.toLocaleString()} requests
                </h2>
                <div className="row">
                  <strong>
                    {priced
                      ? usd(cost(sum)) + " estimated"
                      : "Set rates to estimate costs"}
                  </strong>
                  {b.limit > 0 && (
                    <>
                      of {usd(b.limit)}
                      <progress
                        aria-label="Monthly budget used"
                        max={b.limit}
                        value={cost(sum)}
                      />
                    </>
                  )}
                </div>
                <p>
                  {sum.input.toLocaleString()} input ·{" "}
                  {sum.output.toLocaleString()} output tokens · {sum.estimated}{" "}
                  estimated requests · {sum.pending} reserved · {sum.failures}{" "}
                  failed
                </p>
                <label>
                  Group by
                  <select
                    value={dimension}
                    onChange={(e) => setDimension(e.target.value as Dimension)}
                  >
                    <option value="capability">Capability</option>
                    <option value="actor">User</option>
                    <option value="space">Space</option>
                  </select>
                </label>
                {!rows.size && <p>No usage recorded this month.</p>}
                {Array.from(rows, ([key, row]) => (
                  <div className="usage-line" key={key}>
                    <div className="row">
                      <strong>{key}</strong>
                      <strong className="push">
                        {priced ? usd(cost(row)) : ""}
                      </strong>
                    </div>
                    <p>
                      {row.requests} requests · {row.input.toLocaleString()} in
                      · {row.output.toLocaleString()} out · {row.failures}{" "}
                      failed
                    </p>
                  </div>
                ))}
                <h2>Workspace spending limit</h2>
                <p>
                  Use the same estimates for all models and spaces. Current
                  rates also price earlier usage. A zero limit allows unlimited
                  spending. Requests reserve estimated input and up to 4,096
                  output tokens before starting. Provider charges can differ.
                </p>
                <form
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void load(true);
                  }}
                >
                  {Object.entries(fields).map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <input
                        type="number"
                        min="0"
                        step="any"
                        required
                        disabled={busy}
                        value={
                          Number.isNaN(rates[key as keyof Budget])
                            ? ""
                            : rates[key as keyof Budget]
                        }
                        onChange={(e) => {
                          setMessage("");
                          setRates({ ...rates, [key]: e.target.valueAsNumber });
                        }}
                      />
                    </label>
                  ))}
                  <div className="row">
                    <button
                      type="submit"
                      className="primary"
                      disabled={busy || !changed}
                    >
                      Save budget
                    </button>
                    <button
                      type="button"
                      disabled={!changed || busy}
                      onClick={() => setRates(b)}
                    >
                      Reset
                    </button>
                    <span role="status">{message}</span>
                  </div>
                </form>
              </>
            )}
          </div>
        </details>
      </section>
    </div>
  );
}
