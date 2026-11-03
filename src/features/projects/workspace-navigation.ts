export type WorkspaceHistory = { entries: (string | null)[]; index: number };

// Remove dead project destinations while preserving the active page and history cursor.
export function withoutProject(history: WorkspaceHistory, projectId: string): WorkspaceHistory {
  const deleted = (route: string | null) => route === projectId || route === `editor:${projectId}`;
  const active = deleted(history.entries[history.index])
    ? "projects"
    : history.entries[history.index];
  const compact = (routes: (string | null)[]) =>
    routes.filter((route, index) => index === 0 || route !== routes[index - 1]);
  const before = compact([
    ...history.entries.slice(0, history.index).filter((route) => !deleted(route)),
    active,
  ]);
  const after = compact([
    active,
    ...history.entries.slice(history.index + 1).filter((route) => !deleted(route)),
  ]).slice(1);
  return { entries: [...before, ...after], index: before.length - 1 };
}
