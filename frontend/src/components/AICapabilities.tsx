import { request } from "../services/api";
import { useState } from "react";
import type { Team, Project, CapabilityRules } from "../services/api";
import "../pages/maintenance.css";

const features = [
  [
    "assistant",
    "Writing assistant",
    "Draft and refine a page or selection.",
    true,
  ],
  [
    "web",
    "Public URL references",
    "Retrieve public links pasted into assistant prompts.",
    true,
  ],
  [
    "reviews",
    "Page and bulk reviews",
    "Find issues and propose edits across selected pages.",
    false,
  ],
  [
    "answers",
    "Cited answers",
    "Use readable page passages to answer questions and compare sources.",
    false,
  ],
  [
    "authoring",
    "Structured authoring",
    "Draft native tasks, tables, meeting notes and diagrams.",
    false,
  ],
  [
    "discussion",
    "Discussion summaries and replies",
    "Summarize visible comments or draft a thread reply for review.",
    false,
  ],
  [
    "summaries",
    "Checkpoint summaries",
    "Summarize edits for version history.",
    true,
  ],
  [
    "indexing",
    "Semantic search and indexing",
    "Embed new page revisions and search queries. Existing vectors are retained.",
    true,
  ],
] as const;

interface Props {
  teams: Team[];
  projects: Project[];
  rules: CapabilityRules;
  policy: string;
  onChange: (rules: CapabilityRules) => void;
}
export function AICapabilities({
  teams: visibleTeams,
  projects: visibleProjects,
  rules,
  policy,
  onChange,
}: Props) {
  const [all, setAll] = useState<{ teams: Team[]; projects: Project[] }>();
  const [problem, setProblem] = useState("");
  const teams = all?.teams?.length ? all.teams : visibleTeams;
  const projects = all?.projects?.length ? all.projects : visibleProjects;
  const [scope, setScope] = useState("server");
  const project = projects.find((p) => "project:" + p.id === scope);
  const team = teams.find((t) => "team:" + t.id === scope);
  const scopes =
    scope === "server"
      ? []
      : project
        ? ["server", "team:" + project.teamId]
        : ["server"];
  function change(feature: string, value: string) {
    const next = { ...rules, [scope]: { ...rules[scope] } };
    if (value) next[scope][feature] = value;
    else delete next[scope][feature];
    if (!Object.keys(next[scope]).length) delete next[scope];
    onChange(next);
  }
  return (
    <div
      className="maintenance"
      style={{ height: "auto", overflow: "visible" }}
    >
      <section>
        <div className="row">
          <h2>Feature access</h2>
          <span className="push">
            {Object.keys(rules).filter((k) => k !== "server").length} spaces
            with overrides
          </span>
        </div>
        {!all && (
          <div className="row">
            <p>Showing your spaces.</p>
            <button
              type="button"
              onClick={async () => {
                try {
                  setAll(await request("/api/admin/ai/spaces"));
                  setProblem("");
                } catch {
                  setProblem("Could not load the full space directory.");
                }
              }}
            >
              Include spaces I haven’t joined
            </button>
          </div>
        )}
        {problem && <p role="alert">{problem}</p>}
        <label>
          Settings scope
          <select value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="server">Server defaults</option>
            <optgroup label="Team and personal spaces">
              {teams.map((t) => (
                <option key={t.id} value={"team:" + t.id}>
                  {t.name}
                  {rules["team:" + t.id] ? " · custom" : ""}
                </option>
              ))}
            </optgroup>
            <optgroup label="Projects">
              {projects.map((p) => (
                <option key={p.id} value={"project:" + p.id}>
                  {teams.find((t) => t.id === p.teamId)?.name || p.teamId} /{" "}
                  {p.name}
                  {rules["project:" + p.id] ? " · custom" : ""}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        {scope !== "server" && (
          <div className="row">
            <span>
              {project?.name || team?.name} inherits from{" "}
              {project
                ? teams.find((t) => t.id === project.teamId)?.name || "its team"
                : "server defaults"}
              .
            </span>
            <button
              type="button"
              disabled={!rules[scope]}
              onClick={() => {
                const next = { ...rules };
                delete next[scope];
                onChange(next);
              }}
            >
              Reset space to inherited
            </button>
          </div>
        )}
        <p id="ai-access-options">
          <strong>On</strong> enables the feature. <strong>Off</strong> disables
          it but allows exceptions. <strong>Blocked</strong> prevents exceptions.
          {scope !== "server" && (
            <> <strong>Inherit</strong> follows the parent setting.</>
          )}
        </p>
        {features.map(([id, label, description, initial]) => {
          let parent = initial ? "on" : "off";
          for (const s of scopes) {
            if (parent !== "block") parent = rules[s]?.[id] || parent;
          }
          const blocked =
            policy === "disabled" ||
            (policy === "local" && id === "web") ||
            parent === "block";
          const selected =
            rules[scope]?.[id] || (scope === "server" ? parent : "");
          return (
            <div
              key={id}
              className="row"
              style={{
                borderTop:
                  "var(--border-width) var(--border-style) var(--border-color)",
                paddingTop: 12,
              }}
            >
              <div style={{ flex: "1 1 260px" }}>
                <strong>{label}</strong>
                <p>{description}</p>
              </div>
              <div style={{ minWidth: 170 }}>
                <select
                  aria-label={label}
                  aria-describedby="ai-access-options"
                  disabled={blocked}
                  value={blocked ? "block" : selected}
                  onChange={(e) => change(id, e.target.value)}
                >
                  {scope !== "server" && (
                    <option value="">
                      Inherit ({parent === "block" ? "blocked" : parent})
                    </option>
                  )}
                  <option value="on">On</option>
                  <option value="off">Off</option>
                  <option value="block">Blocked</option>
                </select>
                {blocked && (
                  <p>
                    {policy === "disabled" || (policy === "local" && id === "web")
                      ? "AI processing policy"
                      : "Parent setting"}
                  </p>
                )}
              </div>
            </div>
          );
        })}
        <p>
          Changes across scopes are saved together. The provider key stays on
          the server. Exact replacements and rollback work with AI off.
        </p>
      </section>
    </div>
  );
}
