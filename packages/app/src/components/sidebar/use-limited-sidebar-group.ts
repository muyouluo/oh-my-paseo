import { useMemo } from "react";
import {
  selectSidebarGroupVisibility,
  type SidebarGroupVisibility,
  type SidebarGroupVisibilityPolicy,
} from "./sidebar-group-visibility";

const PINNED_POLICY = { kind: "pinned" } as const;

interface LimitedSidebarGroupInput<T> {
  items: readonly T[];
  /**
   * Whether the user revealed the whole group. The caller owns it: a native drop remounts the
   * rows it moved, and a reveal held inside a row would reset with them.
   */
  expanded: boolean;
  /** The container is folded to its header. */
  collapsed: boolean;
  policy?: SidebarGroupVisibilityPolicy<T>;
}

export function useLimitedSidebarGroup<T>({
  items,
  expanded,
  collapsed,
  policy = PINNED_POLICY,
}: LimitedSidebarGroupInput<T>): SidebarGroupVisibility<T> {
  return useMemo(
    () => selectSidebarGroupVisibility({ items, expanded, collapsed, policy }),
    [collapsed, expanded, items, policy],
  );
}
