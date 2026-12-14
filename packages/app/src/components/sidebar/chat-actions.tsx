import { useCallback, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View, type GestureResponderEvent } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import Archive from "lucide-react-native/icons/archive";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  useContextMenu,
} from "@/components/ui/context-menu";
import { PressHighlight } from "@/components/ui/press-highlight";
import { DensityIcon } from "@/components/ui/density-icon";
import { useToast } from "@/contexts/toast-api-context";
import { useArchiveAgent } from "@/hooks/use-archive-agent";
import { runAgentUnarchive } from "@/hooks/use-unarchive-agent";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { resolveCloseAgentTabPolicy } from "@/subagents/policies";
import { closeWorkspaceTab } from "@/workspace-tabs/close";
import { confirmDialog } from "@/utils/confirm-dialog";
import { editIcon } from "@/workbench-icons/dialogs";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import type { Identity } from "@/workbench-icons/identity";

interface Props extends Identity {
  title: string;
  tabId: string;
  hover: boolean;
  children: ReactNode;
}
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
    if (!agent || agent.archivedAt || resolveCloseAgentTabPolicy(agent).kind === "layout-only")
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
function More() {
  const { t } = useTranslation();
  const menu = useContextMenu();
  const open = useCallback(
    (event: GestureResponderEvent) => {
      event.stopPropagation();
      const { pageX: x, pageY: y } = event.nativeEvent;
      menu.setAnchorRect({ x, y, width: 0, height: 0 });
      menu.setOpen(true);
    },
    [menu],
  );
  return (
    <PressHighlight
      onPress={open}
      style={styles.action}
      accessibilityRole="button"
      accessibilityLabel={t("workbenchIcons.more")}
      testID="sidebar-chat-more"
    >
      <DensityIcon icon={Ellipsis} size="sm" color="foregroundMuted" />
    </PressHighlight>
  );
}
export function ChatActions(props: Props) {
  const { agentId, workspaceId, serverId, title, tabId, hover, children } = props;
  const { t } = useTranslation();
  const child = useSessionStore((state) => {
    const session = state.sessions[serverId];
    return agentId
      ? !!(session?.agents.get(agentId) ?? session?.agentDetails.get(agentId))?.parentAgentId
      : false;
  });
  const archive = useArchiveChat(props);
  const rename = useCallback(() => {
    if (agentId) editIcon({ kind: "rename", agentId, title, serverId });
  }, [agentId, title, serverId]);
  const icon = useCallback(
    () => editIcon({ kind: "symbol", agentId, workspaceId, serverId }),
    [agentId, workspaceId, serverId],
  );
  const close = useCallback(
    () => void closeWorkspaceTab(serverId + ":" + workspaceId, tabId),
    [serverId, workspaceId, tabId],
  );
  return (
    <ContextMenu>
      {children}
      {hover && agentId && !child ? (
        <PressHighlight
          style={styles.action}
          accessibilityRole="button"
          accessibilityLabel={t("workbenchIcons.archive")}
          testID={"sidebar-archive-" + tabId}
          onPress={archive}
        >
          <DensityIcon icon={Archive} size="sm" color="foregroundMuted" />
        </PressHighlight>
      ) : null}
      {hover ? <More /> : null}
      <ContextMenuContent width={216} testID="sidebar-chat-menu">
        {agentId ? (
          <ContextMenuItem onSelect={rename} testID="sidebar-rename-chat">
            {t("workbenchIcons.rename")}
          </ContextMenuItem>
        ) : null}
        {agentId ? (
          <ContextMenuItem onSelect={icon} testID="sidebar-change-chat-icon">
            {t("workbenchIcons.change")}
          </ContextMenuItem>
        ) : null}
        {agentId && !child ? (
          <ContextMenuItem onSelect={archive} testID="sidebar-archive-chat">
            {t("workbenchIcons.archive")}
          </ContextMenuItem>
        ) : (
          <ContextMenuItem onSelect={close}>
            {agentId ? t("common.actions.close") : t("workbenchIcons.discard")}
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
const styles = StyleSheet.create((theme) => ({
  action: {
    alignItems: "center",
    justifyContent: "center",
    width: 24,
    height: 28,
    borderRadius: theme.borderRadius.md,
  },
  undo: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  notice: { fontSize: theme.fontSize.base, color: theme.colors.foreground },
  undoText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.accentBright,
    fontWeight: theme.fontWeight.semibold,
  },
  undoButton: { padding: theme.spacing[1] },
}));
