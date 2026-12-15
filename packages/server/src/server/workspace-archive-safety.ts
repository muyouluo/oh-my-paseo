import { createHash } from "node:crypto";
import { access } from "node:fs/promises";
import { isRealpathInsideRoot, createRealpathAwarePathMatcher } from "../utils/path.js";
import { runGitCommand } from "../utils/run-git-command.js";
import { deletePaseoWorktree, readWorktreeHeadReference } from "../utils/worktree.js";
import type { TerminalManager } from "../terminal/terminal-manager.js";
import type { AgentManager } from "./agent/agent-manager.js";
import type { AgentStorage } from "./agent/agent-storage.js";
import type { PersistedWorkspaceRecord } from "./workspace-registry.js";
import type { ActiveWorkspaceRef } from "./workspace-archive-service.js";

interface Dependencies {
  manager: Pick<AgentManager, "listAgents" | "recordBusy">;
  storage: Pick<AgentStorage, "listByWorkspace">;
  terminals: Pick<TerminalManager, "getTerminals" | "listDirectories"> | null;
}

// Match archiveWorkspaceContents, including internal agents and sessions without an open tab.
// A terminal can appear both under its cwd and under an ancestor in listDirectories.
export async function inspectWorkspaceArchive(
  { manager, storage, terminals }: Dependencies,
  workspaceId: string,
) {
  const [stored, buckets] = await Promise.all([
    storage.listByWorkspace(workspaceId),
    terminals
      ? Promise.all(
          terminals.listDirectories().map((cwd) => terminals.getTerminals(cwd, { workspaceId })),
        )
      : [],
  ]);
  const ids = new Set(
    stored.filter((r) => r.workspaceId === workspaceId && !r.archivedAt).map((r) => r.id),
  );
  const pending = new Set<string>();
  for (const agent of manager.listAgents({ includeInternal: true })) {
    if (agent.workspaceId !== workspaceId) continue;
    ids.add(agent.id);
    if (agent.pendingPermissions.size) pending.add(agent.id);
  }
  const members = [...ids].sort();
  const running = members.filter((id) => !pending.has(id) && manager.recordBusy(id));
  const terminalIds = [
    ...new Set(
      buckets
        .flat()
        .filter((t) => t.workspaceId === workspaceId)
        .map((t) => t.id),
    ),
  ].sort();
  // Ignore streaming timestamps. Replacing one busy chat with another must invalidate consent.
  const revision = createHash("sha256")
    .update(JSON.stringify([workspaceId, members, running, [...pending].sort(), terminalIds]))
    .digest("hex");
  return {
    chats: members.length,
    running: running.length,
    pending: pending.size,
    terminals: terminalIds.length,
    revision,
  };
}

export async function managedArchivePath(workspace: PersistedWorkspaceRecord) {
  if (
    workspace.archivedAt &&
    workspace.kind === "worktree" &&
    workspace.isPaseoOwnedWorktree &&
    !workspace.worktreeManagerPluginId &&
    workspace.mainRepoRoot &&
    workspace.worktreeRoot &&
    workspace.head?.startsWith("refs/heads/")
  ) {
    const root = workspace.worktreeRoot;
    return access(root).then(
      () => root,
      () => undefined,
    );
  }
  return undefined;
}

// Called under the checkout lock. Only the daemon supplies a path. Do not run teardown
// commands, plugins or forced removal on an archive the user may have left months ago.
export async function cleanArchivedWorktree(input: {
  workspace: PersistedWorkspaceRecord | null;
  archivedAt: string;
  checkoutPath: string | null;
  active: ActiveWorkspaceRef[];
  paseoHome?: string;
  worktreesBaseRoot?: string;
}) {
  const { workspace, archivedAt, checkoutPath, active } = input;
  if (!workspace || !checkoutPath || workspace.archivedAt !== archivedAt || !workspace.mainRepoRoot)
    return false;
  const root = await managedArchivePath(workspace);
  if (
    !root ||
    !createRealpathAwarePathMatcher(root)(checkoutPath) ||
    isRealpathInsideRoot(root, workspace.mainRepoRoot) ||
    active.some(
      (w) =>
        isRealpathInsideRoot(root, w.cwd) ||
        (w.worktreeRoot && isRealpathInsideRoot(root, w.worktreeRoot)),
    )
  )
    return false;
  if ((await readWorktreeHeadReference(root)) !== workspace.head) return false;
  // Git worktree remove also discards ignored files, including local secrets.
  const status = await runGitCommand(
    ["status", "--porcelain", "--ignored", "--untracked-files=normal", "--ignore-submodules=none"],
    { cwd: root },
  );
  if (status.stdout.length) return false;
  await deletePaseoWorktree({
    cwd: workspace.mainRepoRoot,
    worktreePath: root,
    paseoHome: input.paseoHome,
    worktreesBaseRoot: input.worktreesBaseRoot,
    force: false,
    teardownCwds: [],
  });
  return true;
}
