import type { WorkspaceTab, WorkspaceTabTarget } from "@/workspace-tabs/model";
import { buildDeterministicWorkspaceTabId } from "@/workspace-tabs/identity";

export interface WorkspaceChatLink {
  tabId: string;
  target: Extract<WorkspaceTabTarget, { kind: "agent" | "draft" }>;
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
  // One conversation already has a direct shortcut on its workspace row.
  return chats.length > 1 ? chats : [];
}
