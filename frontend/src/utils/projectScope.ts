/** Abbreviations are unique only within their parent team. */
export function resolveProject<T extends { teamId: string; id: string; abbreviation?: string }>(
  projects: T[], teamId?: string | null, routeKey?: string
): T | undefined {
  if (!teamId || !routeKey) return undefined;
  const local = projects.filter(p => p.teamId === teamId);
  return local.find(p => p.id === routeKey) ?? local.find(p => p.abbreviation === routeKey);
}
