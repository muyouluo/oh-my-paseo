import type { SidebarWorkspaceEntry } from "@/hooks/sidebar-workspaces-view-model";

import type { ReviewConversation } from "@/utils/workspace-agent-activity";

export type ActivityRowData<T = SidebarWorkspaceEntry> = T & { reviewChat?: ReviewConversation };

export type ActivitySource = Pick<
  SidebarWorkspaceEntry,
  | "workspaceKey"
  | "statusBucket"
  | "background"
  | "createdAt"
  | "lastUserMessageAt"
  | "statusEnteredAt"
  | "conversations"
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
> & { reviewChat?: ReviewConversation };

// Match a project and branch in either order, without changing the activity sort.
export function matchActivity<T extends SearchableActivity>(rows: T[], query: string): T[] {
  const terms = query.trim().normalize("NFKC").toLowerCase().split(/\s+/);
  if (!terms[0]) return rows;
  return rows.filter((row) => {
    const fields = [
      row.name,
      row.projectName,
      row.currentBranch,
      row.workspaceDirectory,
      row.reviewChat?.title,
    ]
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
  const review: ActivityRowData<T>[] = [];
  for (const row of recent) {
    const summary = row.conversations;
    const busy = row.statusBucket === "running" || row.statusBucket === "waiting";
    if (busy || summary?.counts.running || summary?.counts.waiting) active.push(row);
    if (summary?.review.length) {
      for (const chat of summary.review) {
        review.push({
          ...row,
          statusBucket: chat.status,
          statusEnteredAt: chat.at,
          reviewChat: chat,
        });
      }
    } else if (!busy && row.statusBucket !== "done") {
      // A workspace-only signal can arrive before the conversation directory is hydrated.
      review.push(row);
    }
  }
  // A request for input or a failure should not disappear below unread completions.
  // Within a group, show new conversation events first and retain stable order on ties.
  const rank = { needs_input: 0, failed: 1, attention: 2, done: 3, waiting: 3, running: 3 };
  review.sort(
    (left, right) =>
      rank[left.statusBucket] - rank[right.statusBucket] ||
      (right.reviewChat?.at.getTime() ?? 0) - (left.reviewChat?.at.getTime() ?? 0),
  );
  return { recent, active, review };
}
