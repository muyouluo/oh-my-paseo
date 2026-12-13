import type { SidebarStateBucket } from "@/hooks/sidebar-workspaces-view-model";

export interface SidebarGroupVisibilityInput<T> {
  items: readonly T[];
  /** "Show more" revealed the rows past the limit. */
  expanded: boolean;
  /** The container is folded to its header. */
  collapsed: boolean;
  policy: SidebarGroupVisibilityPolicy<T>;
}

export interface SidebarGroupVisibility<T> {
  visibleItems: T[];
  canToggle: boolean;
  /** How many rows "Show more" reveals. */
  hiddenCount: number;
}

export type SidebarGroupVisibilityPolicy<T> =
  | { kind: "pinned" }
  | { kind: "workspaces"; getStatusBucket: (item: T) => SidebarStateBucket };

// A placement can outrun its entry: a retained sidebar that is inactive (compact layout with the
// sidebar closed) or still waiting for sessions keeps an empty entry map. A missing entry renders
// no row, so it counts as Done and claims no slot past the limit.
export function createWorkspaceVisibilityPolicy<T extends { workspaceKey: string }>(
  entriesByKey: ReadonlyMap<string, { statusBucket: SidebarStateBucket }>,
): SidebarGroupVisibilityPolicy<T> {
  return {
    kind: "workspaces",
    getStatusBucket: (item) => entriesByKey.get(item.workspaceKey)?.statusBucket ?? "done",
  };
}

// Navigation does not change the visible order. A selected workspace follows the same
// fold and row limit as its siblings, including after the user chooses Show less.
export function selectSidebarGroupVisibility<T>({
  items,
  expanded,
  collapsed,
  policy,
}: SidebarGroupVisibilityInput<T>): SidebarGroupVisibility<T> {
  if (collapsed) return { visibleItems: [], canToggle: false, hiddenCount: 0 };

  const baseline =
    policy.kind === "pinned"
      ? items.slice(0, 20)
      : items.filter((item, index) => index < 7 || policy.getStatusBucket(item) !== "done");
  const hiddenCount = items.length - baseline.length;
  return {
    visibleItems: expanded && hiddenCount > 0 ? items.slice() : baseline,
    canToggle: hiddenCount > 0,
    hiddenCount,
  };
}
