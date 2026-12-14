import type { PendingCreateAttempt } from "@/stores/create-flow-store";
import type { WorkspaceTab, WorkspaceTabTarget } from "@/workspace-tabs/model";
import { buildDeterministicWorkspaceTabId } from "@/workspace-tabs/identity";

import { aggregateSidebarStateBuckets, type SidebarStateBucket } from "@/utils/sidebar-agent-state";

export function workspaceRowStatus(
  summary: SidebarStateBucket,
  visible: ReadonlySet<SidebarStateBucket>,
  expanded: boolean,
  terminal: SidebarStateBucket,
  scripts: boolean,
): SidebarStateBucket {
  // Keep independent work visible when a conversation owns the same badge.
  const own = expanded && visible.has(summary) ? "done" : summary;
  return aggregateSidebarStateBuckets([
    own,
    terminal,
    scripts ? "running" : "done",
    ...(expanded ? [] : visible),
  ]);
}

export interface WorkspaceChatLink {
  tabId: string;
  target: Extract<WorkspaceTabTarget, { kind: "agent" | "draft" }>;
}

// The directory can announce the new agent before createAgent resolves. As in
// tab reconciliation, let the draft own its row until its target is replaced.
export function sidebarAutoOpenIds(
  tabs: readonly WorkspaceTab[],
  directory: readonly string[] | undefined,
  serverId: string,
  pendingByDraftId: Readonly<
    Record<string, Pick<PendingCreateAttempt, "serverId" | "agentId" | "lifecycle">>
  >,
): readonly string[] | undefined {
  if (!directory?.length) return directory;
  let available = directory;
  for (const { target } of tabs) {
    if (target.kind !== "draft") continue;
    const pending = pendingByDraftId[target.draftId];
    if (!pending || pending.serverId !== serverId || pending.lifecycle === "abandoned") continue;
    // Only defer extra directory rows while the id is unknown. Existing tabs
    // stay visible, including other drafts and agents in this workspace.
    if (!pending.agentId && pending.lifecycle === "active") return [];
    if (pending.agentId) available = available.filter((id) => id !== pending.agentId);
  }
  return available;
}

// Focus is deliberately not an input. Switching tabs never reorders or hides siblings.
export function workspaceChats(
  tabs: readonly WorkspaceTab[],
  autoOpen: readonly string[] = [],
  hidden?: ReadonlySet<string>,
): WorkspaceChatLink[] {
  const chats: WorkspaceChatLink[] = [];
  const represented = new Set<string>();
  for (const { target, tabId } of tabs) {
    if (target.kind === "agent") {
      if (hidden?.has(target.agentId) || represented.has(target.agentId)) continue;
      represented.add(target.agentId);
    } else if (target.kind !== "draft") continue;
    chats.push({ tabId, target });
  }
  for (const agentId of autoOpen) {
    if (hidden?.has(agentId) || represented.has(agentId)) continue;
    const target = { kind: "agent", agentId } as const;
    chats.push({ tabId: buildDeterministicWorkspaceTabId(target), target });
  }
  return chats;
}
