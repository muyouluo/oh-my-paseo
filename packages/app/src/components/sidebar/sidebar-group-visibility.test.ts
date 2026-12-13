import { describe, expect, it } from "vitest";
import type { SidebarStateBucket } from "@/hooks/sidebar-workspaces-view-model";
import {
  createWorkspaceVisibilityPolicy,
  selectSidebarGroupVisibility,
} from "./sidebar-group-visibility";

function rows(count: number) {
  return Array.from({ length: count }, (_, index) => ({ workspaceKey: "host:" + index }));
}

const workspaces = createWorkspaceVisibilityPolicy(new Map());

describe("selectSidebarGroupVisibility", () => {
  it.each([0, 1, 7, 8, 12])(
    "counts every row beyond seven among %i finished workspaces",
    (count) => {
      const items = rows(count);
      const limited = selectSidebarGroupVisibility({
        items,
        expanded: false,
        collapsed: false,
        policy: workspaces,
      });
      expect(limited).toEqual({
        visibleItems: items.slice(0, 7),
        canToggle: count > 7,
        hiddenCount: Math.max(0, count - 7),
      });
    },
  );

  it("keeps unfinished overflow in order and restores the exact list on expansion", () => {
    const items = rows(14);
    const states: SidebarStateBucket[] = [
      "waiting",
      "failed",
      "running",
      "needs_input",
      "attention",
    ];
    const entries = new Map(
      states.map((statusBucket, index) => [items[8 + index]!.workspaceKey, { statusBucket }]),
    );
    const policy = createWorkspaceVisibilityPolicy(entries);
    const limited = selectSidebarGroupVisibility({
      items,
      expanded: false,
      collapsed: false,
      policy,
    });
    expect(limited.visibleItems).toEqual([...items.slice(0, 7), ...items.slice(8, 13)]);
    expect(limited.hiddenCount).toBe(2);
    expect(limited.canToggle).toBe(true);
    const expanded = selectSidebarGroupVisibility({
      items,
      expanded: true,
      collapsed: false,
      policy,
    });
    expect(expanded.visibleItems).toEqual(items);
    expect(expanded.canToggle).toBe(true);
    expect(expanded.hiddenCount).toBe(2);
  });

  it("does not offer Show more when all overflow is unfinished", () => {
    const items = rows(8);
    const policy = createWorkspaceVisibilityPolicy(
      new Map([[items[7]!.workspaceKey, { statusBucket: "running" as const }]]),
    );
    expect(
      selectSidebarGroupVisibility({ items, expanded: false, collapsed: false, policy }),
    ).toEqual({ visibleItems: items, canToggle: false, hiddenCount: 0 });
  });

  it("limits pinned rows to twenty and never promotes a row over the saved order", () => {
    const items = rows(22);
    const input = { items, collapsed: false, policy: { kind: "pinned" } as const };
    expect(selectSidebarGroupVisibility({ ...input, expanded: true }).visibleItems).toEqual(items);
    expect(selectSidebarGroupVisibility({ ...input, expanded: false })).toEqual({
      visibleItems: items.slice(0, 20),
      canToggle: true,
      hiddenCount: 2,
    });
  });

  it.each([true, false])(
    "folding hides all rows and links regardless of expansion (%s)",
    (expanded) => {
      const items = rows(25);
      for (const policy of [
        { kind: "pinned" } as const,
        createWorkspaceVisibilityPolicy(
          new Map(items.map((item) => [item.workspaceKey, { statusBucket: "waiting" as const }])),
        ),
      ]) {
        expect(selectSidebarGroupVisibility({ items, expanded, collapsed: true, policy })).toEqual({
          visibleItems: [],
          canToggle: false,
          hiddenCount: 0,
        });
      }
    },
  );
});
