import type { SidebarWorkspaceEntry } from "@/hooks/sidebar-workspaces-view-model";

export type ActivitySource = Pick<
  SidebarWorkspaceEntry,
  | "workspaceKey"
  | "statusBucket"
  | "background"
  | "createdAt"
  | "lastUserMessageAt"
  | "statusEnteredAt"
  | "archivingAt"
>;

// The setup controls above the editor must remain reachable when a pasted message
// expands it. Phone activity has an independent scroll surface above the controls.
export function activityLayout(compact: boolean, height: number, editorHeight: number) {
  if (compact) return { limit: 8, collapseHeading: false };
  const space = height - Math.max(125, editorHeight);
  // Reserve chrome, title, form fields and the list heading, then room for each row
  // including its share of the gutters. Extra workspaces are reachable by scrolling.
  const limit = Math.min(7, Math.max(0, Math.floor((space - 285) / 90)));
  return { limit, collapseHeading: space < 246 };
}

export function activityTime(row: ActivitySource): Date | null {
  let mostRecent: Date | null = null;
  for (const value of [row.createdAt, row.lastUserMessageAt, row.statusEnteredAt]) {
    if (value && (!mostRecent || value > mostRecent)) mostRecent = value;
  }
  return mostRecent;
}

type SearchableActivity = Pick<
  SidebarWorkspaceEntry,
  "projectName" | "name" | "currentBranch" | "workspaceDirectory"
>;

// Match a project and branch in either order, without changing the activity sort.
export function matchActivity<T extends SearchableActivity>(rows: T[], query: string): T[] {
  const terms = query.trim().normalize("NFKC").toLowerCase().split(/\s+/);
  if (!terms[0]) return rows;
  return rows.filter((row) => {
    const fields = [row.name, row.projectName, row.currentBranch, row.workspaceDirectory]
      .join(" ")
      .normalize("NFKC")
      .toLowerCase();
    return terms.every((term) => fields.includes(term));
  });
}

export function workspaceActivity<T extends ActivitySource>(source: Iterable<T>) {
  const recent = Array.from(source)
    .filter((row) => !row.background && !row.archivingAt)
    .sort((a, b) => (activityTime(b)?.getTime() ?? 0) - (activityTime(a)?.getTime() ?? 0));
  const active: T[] = [];
  const review: T[] = [];
  for (const row of recent) {
    if (row.statusBucket === "running" || row.statusBucket === "waiting") active.push(row);
    else if (row.statusBucket !== "done") review.push(row);
  }
  // A request for input or a failure should not disappear below unread completions.
  // Array.sort is stable, keeping the existing order inside each priority.
  const rank = { needs_input: 0, failed: 1, attention: 2, done: 3, waiting: 3, running: 3 };
  review.sort((left, right) => rank[left.statusBucket] - rank[right.statusBucket]);
  return { recent, active, review };
}
