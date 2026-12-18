import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Bell } from "lucide-react";
import { request } from "../services/api";

export function ReviewNotification() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const data = await request("/api/maintenance/jobs?unread");
        if (active) setCount(data?.count || 0);
      } catch {
        /* Notification checks must not interrupt editing. */
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("kollab:review-jobs", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("kollab:review-jobs", refresh);
    };
  }, []);
  if (!count) return null;
  const label =
    count +
    " completed " +
    (count === 1 ? "review" : "reviews") +
    " · Open Change Sets";
  return (
    <Link
      aria-label={label}
      title={label}
      to="/maintenance/history"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        fontSize: 13,
        padding: "6px 8px",
        borderRadius: "var(--border-radius-button)",
        color: "var(--primary-contrast)",
        background: "var(--primary-color)",
        textDecoration: "none",
      }}
    >
      <Bell size={15} />
      {count}
    </Link>
  );
}
