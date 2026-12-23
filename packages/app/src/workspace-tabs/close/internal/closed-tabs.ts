import { createStore } from "zustand/vanilla";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import { panelResourceKey } from "@/panels/panel-manifest";
import type { WorkspaceTabTarget } from "@/workspace-tabs/model";

/** Maximum closed tabs kept per workspace on this client. */
export const MAX_CLOSED_TABS_PER_WORKSPACE = 10;

export interface ClosedWorkspaceTabEntry {
  target: WorkspaceTabTarget;
  tabState?: JsonValue;
  paneId: string;
  index: number;
  afterTabId?: string;
}

export type ClosedTabsByWorkspace = Readonly<
  Record<string, readonly ClosedWorkspaceTabEntry[] | undefined>
>;

/**
 * Tabs whose contents can be restored without reviving a dead process, discarded draft,
 * ephemeral launcher, or destroyed resident browser view.
 */
export function isRecoverableClosedTabTarget(target: WorkspaceTabTarget): boolean {
  switch (target.kind) {
    case "terminal":
    case "draft":
    case "new_tab":
    case "browser":
      return false;
    case "agent":
    case "provider_subagent":
    case "changes_tree":
    case "files":
    case "pull_request":
    case "file":
    case "working_diff":
    case "plugin":
    case "setup":
    case "commit_diff":
      return true;
  }
}

export function createClosedWorkspaceTabsStore() {
  const store = createStore<ClosedTabsByWorkspace>(() => ({}));
  function push(workspaceKey: string, entries: readonly ClosedWorkspaceTabEntry[]): void {
    const recoverable = entries.filter((entry) => isRecoverableClosedTabTarget(entry.target));
    if (!workspaceKey || recoverable.length === 0) return;

    const incomingKeys = new Set(recoverable.map((entry) => panelResourceKey(entry.target)));
    store.setState((state) => {
      const existing = state[workspaceKey] ?? [];
      const deduplicated = existing.filter(
        (entry) => !incomingKeys.has(panelResourceKey(entry.target)),
      );
      // Incoming entries are ordered oldest-to-newest; most recent sits at index 0.
      const next = [...recoverable.toReversed(), ...deduplicated].slice(
        0,
        MAX_CLOSED_TABS_PER_WORKSPACE,
      );
      return { ...state, [workspaceKey]: next };
    });
  }

  function pop(workspaceKey: string): ClosedWorkspaceTabEntry | null {
    const current = store.getState()[workspaceKey];
    if (!current || current.length === 0) return null;
    const [head, ...rest] = current;
    store.setState((state) => {
      if (rest.length === 0) {
        const { [workspaceKey]: _removed, ...remaining } = state;
        return remaining;
      }
      return { ...state, [workspaceKey]: rest };
    }, true);
    return head ?? null;
  }

  return { store, push, pop };
}
