import { getParentAgentIdFromLabels } from "@getpaseo/protocol/agent-labels";
import { createHash } from "node:crypto";
import type { WorkspaceRecordsDeleteRequest } from "@getpaseo/protocol/messages";
import type { AgentManager } from "./agent/agent-manager.js";
import type { AgentStorage } from "./agent/agent-storage.js";
import type { WorkspaceRegistry } from "./workspace-registry.js";

interface Dependencies {
  registry: Pick<WorkspaceRegistry, "get" | "remove">;
  storage: Pick<AgentStorage, "listByWorkspace">;
  manager: Pick<
    AgentManager,
    "listAgents" | "recordBusy" | "deleteIdleRecord" | "removingWorkspaceRecords" | "detachAgent"
  >;
  stop: (workspaceId: string) => Promise<void>;
}

interface Result {
  revision: string | null;
  count: number;
  deleted: boolean;
  error: "changed" | "busy" | "failed" | null;
}

export function rejectedDeletion(error: NonNullable<Result["error"]>): Result {
  return { revision: null, count: 0, deleted: false, error };
}

// The caller owns the checkout lock. Never use archiveByScope here: it can remove a
// managed Git worktree. Two independently owned workspaces may have the exact same cwd.
export async function deleteWorkspaceRecords(
  { registry, storage, manager, stop }: Dependencies,
  { workspaceId, target, revision }: WorkspaceRecordsDeleteRequest,
): Promise<Result> {
  const workspace = await registry.get(workspaceId);
  if (!workspace) return rejectedDeletion("changed");
  const members = await storage.listByWorkspace(workspaceId);
  const records = members
    .filter(
      (r) =>
        r.workspaceId === workspaceId && (target.kind === "workspace" || r.id === target.agentId),
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  if (target.kind === "chat" && records.length !== 1) return rejectedDeletion("changed");
  // A separately registered child owns its own record. Keep it accessible
  // when only the parent chat is removed, including in the archived list.
  const children =
    target.kind === "chat"
      ? members.filter(
          (r) =>
            r.workspaceId === workspaceId &&
            r.id !== target.agentId &&
            getParentAgentIdFromLabels(r.labels) === target.agentId,
        )
      : [];
  const ids = new Set(records.map((r) => r.id));
  const live = manager.listAgents({ includeInternal: true });
  if (
    live.some(
      (a) =>
        (ids.has(a.id) && a.workspaceId !== workspaceId) ||
        (target.kind === "workspace" && a.workspaceId === workspaceId && !ids.has(a.id)),
    ) ||
    records.some((r) => manager.recordBusy(r.id))
  )
    return rejectedDeletion("busy");
  const version = createHash("sha256")
    .update(
      JSON.stringify([
        workspaceId,
        workspace.archivedAt,
        workspace.displayName,
        target.kind,
        records.map((r) => [r.id, r.archivedAt, r.updatedAt]),
        children.map((r) => r.id).sort(),
      ]),
    )
    .digest("hex");
  const count = records.length;
  if (revision === null) return { revision: version, count, deleted: false, error: null };
  if (revision !== version) return rejectedDeletion("changed");

  const remove = async (): Promise<Result> => {
    if (target.kind === "workspace") await stop(workspaceId);
    for (const child of children) await manager.detachAgent(child.id);
    for (const record of records) {
      const deleted = await manager.deleteIdleRecord(record);
      if (!deleted) return rejectedDeletion("changed");
    }
    if (target.kind === "workspace") {
      // A partial failure must leave a visible, retryable workspace.
      if ((await storage.listByWorkspace(workspaceId)).length) return rejectedDeletion("changed");
      await registry.remove(workspaceId);
    }
    return { revision: null, count, deleted: true, error: null };
  };
  return target.kind === "workspace"
    ? manager.removingWorkspaceRecords(workspaceId, remove)
    : remove();
}
