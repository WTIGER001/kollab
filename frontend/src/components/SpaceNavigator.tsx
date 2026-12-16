import { useState } from "react";
import {
  Briefcase,
  ChevronDown,
  ChevronRight,
  Grid2X2,
  Layers,
  Pin,
  Plus,
  Search,
  User,
  X,
} from "lucide-react";
import type { Project, Team } from "../services/api";
import { useAppStore } from "../store/useAppStore";
import { useExpandedKeys } from "../hooks/useExpandedKeys";
import "./SpaceNavigator.css";

interface Props {
  teams: Team[];
  projects: Project[];
  owner: string;
  loading?: boolean;
  retry?: () => void;
  onOpen: (path: string) => void;
  onCreate: (teamId: string, projectId: string | null) => void;
  onCreateSpace: () => void;
  onClose?: () => void;
}

export function SpaceNavigator({
  teams,
  projects,
  owner,
  loading,
  retry,
  onOpen,
  onCreate,
  onCreateSpace,
  onClose,
}: Props) {
  const [query, setQuery] = useState("");
  const { expanded, change } = useExpandedKeys("kollab:spaces:" + owner);
  const pins = useAppStore((s) => s.pinnedSpaces);
  const togglePin = useAppStore((s) => s.togglePin);
  const status = useAppStore((s) => s.preferenceStatus);
  const filter = query.trim().toLowerCase();
  const matches = (space: Team | Project) =>
    [space.name, space.abbreviation].some((value) =>
      value?.toLowerCase().includes(filter),
    );
  const personal = teams.find((t) => t.id === "personal_" + owner);
  const shared = teams
    .filter((t) => !t.id.startsWith("personal_"))
    .sort((a, b) => a.name.localeCompare(b.name));
  const children = new Map<string, Project[]>();
  const byKey = new Map<string, { team: Team; project?: Project }>();
  for (const team of shared) byKey.set("team:" + team.id, { team });
  for (const project of projects) {
    const parent = byKey.get("team:" + project.teamId);
    if (!parent) continue;
    byKey.set("project:" + project.id, { team: parent.team, project });
    const items = children.get(project.teamId) ?? [];
    items.push(project);
    children.set(project.teamId, items);
  }
  const pinned = pins.flatMap((key) => byKey.get(key) ?? []);
  const visible = shared.flatMap((team) => {
    const match = matches(team);
    const items = (children.get(team.id) ?? [])
      .filter((p) => match || matches(p))
      .sort((a, b) => a.name.localeCompare(b.name));
    return match || items.length ? [{ team, items }] : [];
  });
  const link = (
    path: string,
    label: string,
    icon: React.ReactNode,
    subtitle?: string,
  ) => (
    <a
      href={path}
      title={subtitle ? subtitle + " / " + label : label}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
          return;
        event.preventDefault();
        onOpen(path);
      }}
    >
      {icon}
      <span>
        {label}
        {subtitle && <small>{subtitle}</small>}
      </span>
    </a>
  );
  function row(
    team: Team,
    project?: Project,
    shortcut = false,
    hasChildren = false,
  ) {
    const target = project ?? team;
    const key = (project ? "project:" : "team:") + target.id;
    const isPersonal = team === personal;
    const path = isPersonal
      ? "/personal"
      : "/teams/" +
        encodeURIComponent(team.abbreviation || team.id) +
        (project
          ? "/p/" + encodeURIComponent(project.abbreviation || project.id)
          : "");
    const label = isPersonal ? "Personal Space" : target.name;
    const context = project ? team.name + " / " + label : label;
    const isPinned = pins.includes(key);
    const open = !!filter || expanded.has(team.id);
    const Icon = project ? Briefcase : isPersonal ? User : Layers;
    const pinLabel = (isPinned ? "Unpin " : "Pin ") + context;
    return (
      <div className="space-row" key={key}>
        {hasChildren && !filter ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={(open ? "Collapse " : "Expand ") + team.name}
            onClick={() => change([team.id], true)}
          >
            {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>
        ) : null}
        {link(
          path,
          label,
          <Icon size={15} />,
          shortcut && project ? team.name : undefined,
        )}
        {!isPersonal && (
          <button
            type="button"
            aria-label={pinLabel}
            title={pinLabel}
            disabled={status === "loading"}
            aria-pressed={isPinned}
            onClick={() => togglePin(key)}
          >
            <Pin size={14} fill={isPinned ? "currentColor" : "none"} />
          </button>
        )}
        {target.canCreatePage && (
          <button
            type="button"
            aria-label={"Create page in " + context}
            title={"Create page in " + context}
            onClick={() => onCreate(team.id, project?.id ?? null)}
          >
            <Plus size={16} />
          </button>
        )}
      </div>
    );
  }
  return (
    <nav aria-label="Space navigator" className="space-nav">
      <div className="space-filter">
        <label>
          <Search size={15} />
          <input
            aria-label="Filter spaces and projects"
            placeholder="Filter spaces…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.stopPropagation();
                setQuery("");
              }
            }}
          />
          {query && (
            <button
              type="button"
              aria-label="Clear filter"
              onClick={() => setQuery("")}
            >
              <X size={15} />
            </button>
          )}
        </label>
        {onClose && (
          <button
            type="button"
            aria-label="Close workspace navigation"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        )}
      </div>
      <div className="space-list">
        {personal && matches(personal) && row(personal)}
        {!filter && pinned.length > 0 && (
          <section aria-label="Pinned">
            <h3>Pinned</h3>
            {pinned.map(({ team, project }) => row(team, project, true))}
          </section>
        )}
        <section aria-label="Spaces">
          <div className="space-heading">
            <h3>Spaces</h3>
            <button
              type="button"
              aria-label="Create space"
              title="Create space"
              onClick={onCreateSpace}
            >
              <Plus size={16} />
            </button>
          </div>
          {retry && (
            <div role="alert">
              Couldn’t load all spaces.{" "}
              <button type="button" onClick={retry}>
                Retry
              </button>
            </div>
          )}
          {loading && <p role="status">Loading spaces…</p>}
          {!loading &&
            !retry &&
            !visible.length &&
            !(filter && personal && matches(personal)) && (
              <p role="status">
                {filter
                  ? "No matching spaces or projects."
                  : "No shared spaces yet."}
              </p>
            )}
          {visible.map(({ team, items }) => (
            <div key={team.id}>
              {row(team, undefined, false, items.length > 0)}
              {items.length > 0 && (filter || expanded.has(team.id)) && (
                <div className="project-branch">
                  {items.map((project) => row(team, project))}
                </div>
              )}
            </div>
          ))}
        </section>
      </div>
      <div className="space-browse">
        {link("/teams", "Browse all spaces", <Grid2X2 size={15} />)}
      </div>
    </nav>
  );
}
