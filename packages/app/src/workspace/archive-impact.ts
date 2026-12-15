import { i18n } from "@/i18n/i18next";
import { selectHostFeature } from "@/runtime/host-features";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { WorkspaceArchiveTarget } from "./workspace-archive";

export interface ArchiveImpact {
  revision: string;
  chats: number;
  running: number;
  pending: number;
  terminals: number;
}

export interface ArchiveInspector {
  inspectWorkspaceArchive(workspaceId: string): Promise<{ impact: ArchiveImpact | null }>;
}

export async function readArchiveImpact(
  client: ArchiveInspector,
  { serverId, workspaceId }: WorkspaceArchiveTarget,
): Promise<ArchiveImpact> {
  // A legacy daemon can delete a checkout on archive. Never fall back to a force prompt.
  if (!selectHostFeature(useSessionStore.getState(), serverId, "workspaceArchiveSafety")) {
    throw new Error(i18n.t("archiveBin.archiveUpgrade"));
  }
  const { impact } = await client.inspectWorkspaceArchive(workspaceId);
  if (!impact) throw new Error(i18n.t("archiveBin.archiveChanged"));
  return impact;
}

export function interruptsWork(impact: ArchiveImpact) {
  return impact.running > 0 || impact.pending > 0 || impact.terminals > 0;
}

export function confirmArchiveImpact(entries: { name: string; impact: ArchiveImpact }[]) {
  const totals = entries.reduce(
    (sum, { impact }) => ({
      chats: sum.chats + impact.chats,
      running: sum.running + impact.running,
      pending: sum.pending + impact.pending,
      terminals: sum.terminals + impact.terminals,
    }),
    { chats: 0, running: 0, pending: 0, terminals: 0 },
  );
  const title = i18n.t("archiveBin.archiveWorkspace");
  const names = entries.filter(({ impact }) => interruptsWork(impact)).map((e) => e.name);
  return confirmDialog({
    title,
    message:
      i18n.t("archiveBin.impact", { ...totals, workspaces: entries.length }) +
      "\n\n" +
      names.join(" · "),
    confirmLabel: title,
    cancelLabel: i18n.t("common.actions.cancel"),
    destructive: true,
  });
}
