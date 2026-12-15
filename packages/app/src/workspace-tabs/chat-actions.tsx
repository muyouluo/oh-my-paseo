import { useCallback, useRef, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import { resolveAgentLabel } from "@/panels/tab-labels";
import type { WorkspaceTabMenuEntry } from "@/screens/workspace/workspace-tab-menu";
import { useToast } from "@/contexts/toast-api-context";
import { useDeleteRecords } from "@/archive-bin/delete-records";
import { useArchiveAgent } from "@/hooks/use-archive-agent";
import { runAgentUnarchive } from "@/hooks/use-unarchive-agent";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { resolveCloseAgentTabPolicy } from "@/subagents/policies";
import { confirmDialog } from "@/utils/confirm-dialog";
import { useAppSettings } from "@/hooks/use-settings";
import { editIcon } from "@/workbench-icons/dialogs";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import type { Identity } from "@/workbench-icons/identity";

function useArchiveChat({ agentId, serverId, workspaceId }: Identity) {
  const { t } = useTranslation();
  const toast = useToast();
  const { archiveAgent } = useArchiveAgent();
  const dismiss = useRef<(() => void) | null>(null);
  const undo = useCallback(async () => {
    if (!agentId) return;
    try {
      const client = getHostRuntimeStore().getClient(serverId);
      const restored = await runAgentUnarchive({
        serverId,
        agentId,
        client,
        isConnected: !!client,
      });
      if (!restored) throw Error();
      navigateToWorkspace({ serverId, workspaceId, target: { kind: "agent", agentId } });
    } catch {
      toast.error(t("workbenchIcons.failed"));
    }
  }, [agentId, serverId, workspaceId, t, toast]);
  const restore = useCallback(() => {
    dismiss.current?.();
    void undo();
  }, [undo]);
  return useCallback(async () => {
    if (!agentId) return;
    const session = useSessionStore.getState().sessions[serverId];
    const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
    if (!agent || agent.archivedAt || resolveCloseAgentTabPolicy(agent).kind === "release-label")
      return;
    if (
      agent.status === "running" ||
      agent.status === "initializing" ||
      agent.pendingPermissions.length
    ) {
      const confirmed = await confirmDialog({
        title: t("workspace.tabs.confirmations.archiveRunningAgentTitle"),
        message: t("workspace.tabs.confirmations.archiveRunningAgentMessage"),
        confirmLabel: t("workbenchIcons.archive"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      });
      if (!confirmed) return;
    }
    try {
      await archiveAgent({ serverId, agentId });
      dismiss.current = toast.show(
        <View style={styles.undo}>
          <Text style={styles.notice}>{t("workbenchIcons.archived")}</Text>
          <PressHighlight
            testID="undo-chat-archive"
            onPress={restore}
            accessibilityRole="button"
            style={styles.undoButton}
          >
            <Text style={styles.undoText}>{t("workbenchIcons.undo")}</Text>
          </PressHighlight>
        </View>,
        { layout: "action", durationMs: 6000, testID: "chat-archived-toast" },
      );
    } catch {
      toast.error(t("workbenchIcons.failed"));
    }
  }, [agentId, serverId, t, archiveAgent, restore, toast]);
}
export function useConversationActions(
  { serverId, workspaceId, agentId }: Identity,
  dismiss?: () => void,
) {
  const { t } = useTranslation();
  const title = useSessionStore((state) => {
    if (!agentId) return null;
    const session = state.sessions[serverId];
    const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
    if (!agent || agent.archivedAt || agent.workspaceId !== workspaceId) return null;
    return resolveAgentLabel(agent.title) ?? t("workspace.tabs.fallback.agent");
  });
  const child = useSessionStore(
    (state) =>
      !!agentId &&
      !!(
        state.sessions[serverId]?.agents.get(agentId) ??
        state.sessions[serverId]?.agentDetails.get(agentId)
      )?.parentAgentId,
  );
  const archive = useArchiveChat({ serverId, workspaceId, agentId });
  const remove = useDeleteRecords();
  const {
    settings: { showConversationBrands },
  } = useAppSettings();
  return useMemo<WorkspaceTabMenuEntry[]>(() => {
    if (!agentId || !title) return [];
    const entries: WorkspaceTabMenuEntry[] = [];
    if (!showConversationBrands)
      entries.push({
        kind: "item",
        key: "chat-icon",
        icon: "palette",
        testID: "workspace-chat-icon",
        label: t("workbenchIcons.change"),
        onSelect: () => {
          dismiss?.();
          editIcon({ kind: "symbol", agentId, workspaceId, serverId });
        },
      });
    if (!child)
      entries.push(
        {
          kind: "item",
          key: "chat-archive",
          icon: "archive",
          testID: "workspace-chat-archive",
          label: t("workbenchIcons.archive"),
          onSelect: () => {
            dismiss?.();
            void archive();
          },
        },
        {
          kind: "item",
          key: "chat-delete",
          icon: "trash",
          testID: "workspace-chat-delete",
          destructive: true,
          label: t("archiveBin.deleteChat"),
          onSelect: () => {
            dismiss?.();
            void remove({ serverId, workspaceId, title, target: { kind: "chat", agentId } });
          },
        },
      );
    return entries.length ? [{ kind: "separator", key: "chat-actions" }, ...entries] : [];
  }, [
    agentId,
    title,
    child,
    archive,
    remove,
    serverId,
    workspaceId,
    t,
    dismiss,
    showConversationBrands,
  ]);
}
const styles = StyleSheet.create((theme) => ({
  undo: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  notice: { fontSize: theme.fontSize.base, color: theme.colors.foreground },
  undoText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.accentBright,
    fontWeight: theme.fontWeight.semibold,
  },
  undoButton: { padding: theme.spacing[1] },
}));
