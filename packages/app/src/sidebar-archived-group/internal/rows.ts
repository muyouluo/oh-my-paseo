import type { ArchivedWorkspace } from "@/archived-workspaces";
import {
  sidebarItemHeight,
  sidebarSectionHeight,
  type SidebarItemKind,
} from "@/components/sidebar/sidebar-metrics";
import type { ControlSizing } from "@/components/ui/control-geometry";

/** Rows the group shows before "Show all" takes over. */
export const ARCHIVED_GROUP_LIMIT = 7;

export interface ArchivedGroup {
  rows: ArchivedWorkspace[];
  showMore: boolean;
}

/**
 * What the Archived group shows, or null when it is absent. `open` is the workspace on screen
 * when it is archived. In an expanded group it takes the last slot if it falls below the limit.
 *
 * Open, the group takes at most half of `space`, the height it shares with the list above it,
 * so a short sidebar shows fewer rows and "Show all" offers the rest. It never scrolls. A row
 * counts as `rowHeight` once one has been measured: a host, project or branch line under the
 * title makes it taller than a one-line row.
 */
export function selectArchivedGroup(input: {
  /** Latest archive first. */
  latest: readonly ArchivedWorkspace[];
  hasMore: boolean;
  open: ArchivedWorkspace | null;
  expanded: boolean;
  /** Null until the sidebar has been measured. */
  space: number | null;
  sizing: ControlSizing;
  /** The tallest rendered row; null until a row has been measured. */
  rowHeight: number | null;
}): ArchivedGroup | null {
  const { latest, open } = input;
  if (latest.length === 0 && !open) return null;
  if (!input.expanded) return { rows: [], showMore: false };

  const maxHeight = input.space === null ? null : input.space / 2;
  const fit = (withShowAll: boolean) =>
    rowsThatFit({
      maxHeight,
      sizing: input.sizing,
      rowHeight: input.rowHeight,
      withShowAll,
    });
  const everything = arrange(input, fit(false));
  return everything.showMore ? arrange(input, fit(true)) : everything;
}

function arrange(
  input: { latest: readonly ArchivedWorkspace[]; hasMore: boolean; open: ArchivedWorkspace | null },
  limit: number,
): ArchivedGroup {
  const { latest, open } = input;
  let rows = latest.slice(0, limit);
  let leftOut = latest.length - rows.length;
  if (open && !rows.some((row) => row.key === open.key)) {
    rows = [...latest.slice(0, limit - 1), open];
    leftOut = latest.length - (rows.length - 1);
  }
  return { rows, showMore: input.hasMore || leftOut > 0 };
}

/** The most rows, up to the limit and at least one, whose group fits in `maxHeight`. */
function rowsThatFit(input: {
  maxHeight: number | null;
  sizing: ControlSizing;
  rowHeight: number | null;
  withShowAll: boolean;
}) {
  const { maxHeight, sizing } = input;
  if (maxHeight === null) return ARCHIVED_GROUP_LIMIT;
  const extraPerRow = measuredExtra(input.rowHeight, sizing);
  for (let count = ARCHIVED_GROUP_LIMIT; count > 1; count--) {
    const height =
      sidebarSectionHeight(groupItems(count, input.withShowAll), sizing) + count * extraPerRow;
    if (height <= maxHeight) return count;
  }
  return 1;
}

/**
 * The rows' heights once one has been measured. A row whose height changed means the rows'
 * layout changed (sizing, or the lines under a title). A rendered row that did not change keeps
 * its height, since it will not report again; a row no longer rendered is forgotten, since its
 * height is stale, and it is measured afresh when it renders again.
 */
export function recordRowHeight(
  heights: ReadonlyMap<string, number>,
  measured: { workspaceKey: string; height: number },
  rendered: readonly string[],
): ReadonlyMap<string, number> {
  const previous = heights.get(measured.workspaceKey);
  if (previous === measured.height) return heights;
  const kept =
    previous === undefined
      ? heights
      : new Map([...heights].filter(([key]) => rendered.includes(key)));
  return new Map(kept).set(measured.workspaceKey, measured.height);
}

/** How tall the open group is with these rows, counting each at the tallest measured height. */
export function openGroupHeight(input: {
  group: ArchivedGroup;
  rowHeight: number | null;
  sizing: ControlSizing;
}): number {
  const { group, sizing } = input;
  const extraPerRow = measuredExtra(input.rowHeight, sizing);
  return (
    sidebarSectionHeight(groupItems(group.rows.length, group.showMore), sizing) +
    group.rows.length * extraPerRow
  );
}

/** How much a measured row differs from the row the table counts; nothing until one is measured. */
function measuredExtra(rowHeight: number | null, sizing: ControlSizing): number {
  return rowHeight === null ? 0 : rowHeight - sidebarItemHeight("row", sizing);
}

function groupItems(rows: number, withShowAll: boolean): SidebarItemKind[] {
  const items: SidebarItemKind[] = Array.from({ length: rows }, () => "row");
  return withShowAll ? [...items, "link"] : items;
}
