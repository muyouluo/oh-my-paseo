import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { WorkspaceRecordsDeleteRequest } from "@getpaseo/protocol/messages";
import { useToast } from "@/contexts/toast-api-context";
import { queryClient } from "@/data/query-client";
import { agentHistoryQueryKey, allAgentHistoryQueryRootKey } from "@/hooks/agent-history-query-key";
import { getFocusedWorkspaceSelection } from "@/navigation/workspace-route-navigation";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { selectHostFeature } from "@/runtime/host-features";
import { useSessionStore } from "@/stores/session-store";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import { redirectIfArchivingActiveWorkspace } from "@/utils/sidebar-workspace-archive-redirect";
import { refreshArchivedWorkspaces } from "@/archived-workspaces";

type DeleteInput = Pick<WorkspaceRecordsDeleteRequest, "target" | "workspaceId"> & {
  serverId: string;
  title: string;
};

export function refreshArchives(serverId: string) {
  refreshArchivedWorkspaces(serverId);
  for (const queryKey of [
    ["archiveBin", serverId],
    ["archivedAgents", serverId],
    agentHistoryQueryKey(serverId),
    allAgentHistoryQueryRootKey(),
  ]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

function clearRemoved({ serverId, workspaceId, target }: DeleteInput) {
  const key = serverId + ":" + workspaceId;
  const store = useWorkspaceLayoutStore.getState();
  const runtime = getHostRuntimeStore();
  if (target.kind === "workspace") {
    redirectIfArchivingActiveWorkspace({
      serverId,
      workspaceId,
      activeWorkspaceSelection: getFocusedWorkspaceSelection(),
    });
    store.purgeWorkspace(key);
    runtime.removeWorkspaceSnapshot(serverId, workspaceId);
    return;
  }
  const { agentId } = target;
  runtime.restoreAgentSnapshot(serverId, agentId, undefined);
  store.unpinAgent(key, agentId);
  const layout = store.layoutByWorkspace[key];
  if (layout)
    for (const tab of collectAllTabs(layout.root)) {
      if (tab.target.kind === "agent" && tab.target.agentId === agentId)
        store.closeTab(key, tab.tabId);
    }
}

export function useDeleteRecords() {
  const { t } = useTranslation();
  const toast = useToast();
  return useCallback(
    async (input: DeleteInput): Promise<boolean> => {
      const { serverId, workspaceId, title, target } = input;
      const runtime = getHostRuntimeStore();
      const client = runtime.getClient(serverId);
      if (!client) {
        toast.error(t("sidebar.workspace.toasts.hostDisconnected"));
        return false;
      }
      if (!selectHostFeature(useSessionStore.getState(), serverId, "workspaceRecordDeletion")) {
        toast.error(t("archiveBin.upgrade"));
        return false;
      }
      const error = (reason: "busy" | "changed" | "failed" | null) => {
        if (reason === "busy") return toast.error(t("archiveBin.busy"));
        if (reason === "changed") return toast.error(t("archiveBin.changed"));
        return toast.error(t("archiveBin.failed"));
      };
      try {
        const preview = await client.deleteWorkspaceRecords({
          workspaceId,
          target,
          revision: null,
        });
        if (!preview.revision) {
          error(preview.error);
          return false;
        }
        const workspace = target.kind === "workspace";
        const label = t(workspace ? "archiveBin.deleteWorkspace" : "archiveBin.deleteChat");
        if (
          !(await confirmDialog({
            title: label,
            message: t(workspace ? "archiveBin.workspacePrompt" : "archiveBin.chatPrompt", {
              name: title,
              count: preview.count,
            }),
            destructive: true,
            confirmLabel: label,
            cancelLabel: t("common.actions.cancel"),
          }))
        )
          return false;
        if (runtime.getClient(serverId) !== client) {
          error("changed");
          return false;
        }
        const result = await client.deleteWorkspaceRecords({
          workspaceId,
          target,
          revision: preview.revision,
        });
        refreshArchives(serverId);
        if (!result.deleted) {
          error(result.error);
          return false;
        }
        clearRemoved(input);
        return true;
      } catch {
        refreshArchives(serverId);
        error("failed");
        return false;
      }
    },
    [t, toast],
  );
}
