import { useEffect, useState } from "react";
import { ArrowRight, CornerUpLeft } from "lucide-react";
import { Link, useInRouterContext } from "react-router-dom";

const pagePath = /^\/teams\/[\w-]+\/(?:p\/[\w-]+\/)?docs\/[\w-]+$/;

export function Presentation({
  type,
  config,
  editing,
  update,
}: {
  type: string;
  config: {
    title?: string;
    url?: string;
    percent?: number;
    date?: string;
    icon?: "arrow-right" | "return";
  };
  editing: boolean;
  update: (k: string, v: string | number) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (type !== "countdown") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [type]);
  const remaining = Math.max(
    0,
    Math.ceil((Date.parse(config.date || "") - now) / 1000),
  );
  const inRouter = useInRouterContext();
  const url = config.url || "";
  const web = /^https?:\/\//i.test(url);
  const target = web && URL.canParse(url) ? new URL(url) : null;
  const internal =
    type === "aura-action" &&
    (pagePath.test(url) ||
      (target?.origin === window.location.origin &&
        pagePath.test(target.pathname)));
  const Icon =
    config.icon === "arrow-right"
      ? ArrowRight
      : config.icon === "return"
        ? CornerUpLeft
        : null;
  const label = (
    <>
      {config.title || url}
      {Icon && <Icon aria-hidden="true" size={18} />}
    </>
  );
  return (
    <div
      className={
        internal && Icon && !editing
          ? "workspace-block page-navigation"
          : "workspace-block"
      }
    >
      {editing && (
        <div className="controls">
          <label>
            Label
            <input
              value={config.title || ""}
              onChange={(e) => update("title", e.target.value)}
            />
          </label>
          {type === "aura-action" && (
            <label>
              URL
              <input
                type="text"
                inputMode="url"
                value={config.url || ""}
                onChange={(e) => update("url", e.target.value)}
              />
            </label>
          )}
          {type === "progress" && (
            <label>
              Percent
              <input
                type="number"
                min="0"
                max="100"
                value={config.percent ?? 0}
                onChange={(e) =>
                  update(
                    "percent",
                    Math.min(100, Math.max(0, Number(e.target.value))),
                  )
                }
              />
            </label>
          )}
          {type === "countdown" && (
            <label>
              Event time (UTC)
              <input
                type="datetime-local"
                value={config.date?.slice(0, 16) || ""}
                onChange={(e) =>
                  update("date", e.target.value ? e.target.value + ":00Z" : "")
                }
              />
            </label>
          )}
        </div>
      )}
      {type === "aura-action" ? (
        internal && inRouter ? (
          <Link className="action" to={url}>
            {label}
          </Link>
        ) : internal || target ? (
          <a className="action" href={url} rel="noopener noreferrer">
            {label}
          </a>
        ) : (
          "Enter a web address"
        )
      ) : (
        <div className="controls">
          <strong>{config.title}</strong>
          {type === "progress" ? (
            <>
              <progress value={config.percent ?? 0} max={100} />
              {config.percent ?? 0}%
            </>
          ) : isNaN(remaining) ? (
            "Choose a date"
          ) : remaining === 0 ? (
            "Ended"
          ) : (
            Math.floor(remaining / 86400) +
            "d " +
            Math.floor((remaining % 86400) / 3600) +
            "h " +
            Math.floor((remaining % 3600) / 60) +
            "m " +
            (remaining % 60) +
            "s"
          )}
        </div>
      )}
    </div>
  );
}
