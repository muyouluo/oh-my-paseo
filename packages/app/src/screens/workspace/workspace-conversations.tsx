import {
  type ConversationScope,
  closeConversations,
  useConversations,
} from "@/workspace-tabs/conversations";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import FilePenLine from "lucide-react-native/icons/file-pen-line";
import Plus from "lucide-react-native/icons/plus";
import { newSidebarChat } from "@/components/sidebar/new-chat";
import { memo, useCallback, useMemo, useEffect, useState, useSyncExternalStore } from "react";
import {
  getWorkspaceArchiveUndoArchivedAgentIds,
  subscribeWorkspaceArchiveIntents,
} from "@/contexts/session-workspace-upserts";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useShallow } from "zustand/react/shallow";
import { CornerStatus } from "@/components/sidebar/project-leading-visual";
import { ChatGlyph } from "@/workbench-icons/identity";
import { PressHighlight } from "@/components/ui/press-highlight";
import { DensityIcon } from "@/components/ui/density-icon";
import { useIsCompactFormFactor } from "@/constants/layout";
import { resolveAgentLabel } from "@/panels/tab-labels";
import { useCreateFlowStore } from "@/stores/create-flow-store";
import { useSessionStore } from "@/stores/session-store";
import {
  collectAllTabs,
  findPaneById,
  useWorkspaceLayoutStore,
} from "@/stores/workspace-layout-store";
import { deriveSidebarStateBucket } from "@/utils/sidebar-agent-state";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { workspaceAutoOpenAgentIds } from "@/workspace-tabs/agent-visibility";
import {
  sidebarAutoOpenIds,
  workspaceChats,
  type WorkspaceChatLink,
} from "@/components/sidebar/workspace-chats";

const status = {
  running: "sidebar.statusBucket.working",
  waiting: "sidebar.statusBucket.waiting",
  needs_input: "sidebar.statusBucket.needsInput",
  failed: "sidebar.statusBucket.failed",
  attention: "sidebar.statusBucket.readyToReview",
} as const;

const ChatLink = memo(function ChatLink({
  serverId,
  workspaceId,
  target,
  tabId,
  active,
  compact,
}: WorkspaceChatLink & {
  serverId: string;
  workspaceId: string;
  active: boolean;
  compact: boolean;
}) {
  const { t } = useTranslation();
  const agentId = target.kind === "agent" ? target.agentId : null;
  const { title, provider, bucket } = useSessionStore(
    useShallow((state) => {
      const session = state.sessions[serverId];
      const agent = agentId
        ? (session?.agents.get(agentId) ?? session?.agentDetails.get(agentId))
        : null;
      return {
        title: resolveAgentLabel(agent?.title),
        provider: agent?.provider ?? "",
        bucket: agent
          ? deriveSidebarStateBucket({
              status: agent.status,
              backgroundWork: agent.backgroundWork,
              waitingOn: agent.waitingOn,
              pendingPermissionCount: agent.pendingPermissions.length,
              requiresAttention: agent.requiresAttention,
              attentionReason: agent.attentionReason,
            })
          : null,
      };
    }),
  );

  const select = useCallback(() => {
    closeConversations();
    if (target.kind === "agent")
      useWorkspaceLayoutStore.getState().unhideAgent(serverId + ":" + workspaceId, target.agentId);
    navigateToWorkspace({ serverId, workspaceId, target });
  }, [serverId, workspaceId, target]);
  const selection = useMemo(() => ({ selected: active }), [active]);
  const state = bucket && bucket !== "done" ? status[bucket] : null;
  const label = title ?? t(agentId ? "workspace.tabs.fallback.agent" : "panels.draft.newAgent");
  const glyph = (
    <View style={styles.art}>
      {agentId ? (
        <ChatGlyph
          agentId={agentId}
          workspaceId={workspaceId}
          serverId={serverId}
          provider={provider}
        />
      ) : (
        <DensityIcon icon={FilePenLine} size="sm" color="foregroundMuted" />
      )}
      {bucket ? (
        <CornerStatus
          bucket={bucket}
          backdrop={active ? "surfaceSidebarSelected" : "surfaceSidebar"}
        />
      ) : null}
    </View>
  );
  return (
    <PressHighlight
      testID={`workspace-conversation-${tabId}`}
      accessibilityRole="tab"
      accessibilityLabel={state ? `${label}, ${t(state)}` : label}
      accessibilityState={selection}
      aria-selected={active}
      onPress={select}
      style={[styles.content, compact && styles.touch, active && styles.selected]}
      highlightStyle={styles.hover}
    >
      {glyph}
      <Text numberOfLines={1} style={[styles.label, active && styles.active]}>
        {label}
      </Text>
      {state ? <Text style={styles.note}>{t(state)}</Text> : null}
      {provider ? (
        <Text numberOfLines={1} style={styles.note}>
          {provider}
        </Text>
      ) : null}
    </PressHighlight>
  );
});

export function WorkspaceConversations({ serverId, workspaceId }: ConversationScope) {
  const { t } = useTranslation();
  const open = useConversations(
    (state) => state.scope?.serverId === serverId && state.scope.workspaceId === workspaceId,
  );
  const [query, setQuery] = useState("");
  useEffect(
    () => () => {
      const scope = useConversations.getState().scope;
      if (scope?.serverId === serverId && scope.workspaceId === workspaceId) closeConversations();
    },
    [serverId, workspaceId],
  );
  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);
  const header = useMemo<SheetHeader>(
    () => ({
      title: t("workbenchIcons.allChats"),
      search: {
        onChange: setQuery,
        resetKey: Number(open),
        placeholder: t("common.placeholders.search"),
        autoFocus: false,
      },
    }),
    [t, open],
  );
  return (
    <AdaptiveModalSheet
      visible={open}
      onClose={closeConversations}
      header={header}
      testID="workspace-conversations"
    >
      {open ? <Contents serverId={serverId} workspaceId={workspaceId} query={query} /> : null}
    </AdaptiveModalSheet>
  );
}

function Contents({ serverId, workspaceId, query }: ConversationScope & { query: string }) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const workspaceKey = serverId + ":" + workspaceId;
  const { layout, pinned } = useWorkspaceLayoutStore(
    useShallow((state) => ({
      layout: state.layoutByWorkspace[workspaceKey],
      pinned: state.pinnedAgentIdsByWorkspace[workspaceKey],
    })),
  );
  const tabs = useMemo(() => (layout ? collectAllTabs(layout.root) : []), [layout]);
  const directory = useSessionStore(
    useShallow((state) => {
      const session = state.sessions[serverId];
      return session ? workspaceAutoOpenAgentIds(session, workspaceId) : undefined;
    }),
  );
  // Local undo restores the workspace row before the daemon finishes teardown.
  // Keep only the conversations active at archive time available during that gap.
  const readRestoring = useCallback(
    () => getWorkspaceArchiveUndoArchivedAgentIds({ serverId, workspaceId }),
    [serverId, workspaceId],
  );
  const restoring = useSyncExternalStore(
    subscribeWorkspaceArchiveIntents,
    readRestoring,
    readRestoring,
  );
  const visibleDirectory = useMemo(
    () => (restoring?.size ? [...new Set([...(directory ?? []), ...restoring])] : directory),
    [directory, restoring],
  );
  const autoOpen = useCreateFlowStore(
    useShallow((state) =>
      sidebarAutoOpenIds(tabs, visibleDirectory, serverId, state.pendingByDraftId),
    ),
  );
  const currentTabs = useSessionStore(
    useShallow((state) => {
      const session = state.sessions[serverId];
      if (!session?.hasHydratedAgents || !tabs.length) return tabs;
      return tabs.filter(({ target }) => {
        if (target.kind !== "agent") return true;
        if (restoring?.has(target.agentId)) return true;
        const agent = session.agents.get(target.agentId);
        if (!agent) return !!pinned?.has(target.agentId);
        return !agent.archivedAt && agent.workspaceId === workspaceId;
      });
    }),
  );
  // Unlike tab reconciliation this directory deliberately includes locally closed sessions.
  const chats = useMemo(() => workspaceChats(currentTabs, autoOpen), [currentTabs, autoOpen]);
  const focused = layout
    ? findPaneById(layout.root, layout.focusedPaneId)?.focusedTabId
    : undefined;
  const term = query.trim().toLocaleLowerCase();
  const filtered = useSessionStore(
    useShallow((state) => {
      if (!term) return chats;
      const session = state.sessions[serverId];
      return chats.filter(({ target }) => {
        const agent =
          target.kind === "agent"
            ? (session?.agents.get(target.agentId) ?? session?.agentDetails.get(target.agentId))
            : null;
        return [
          agent?.title,
          agent?.provider,
          target.kind === "draft" ? t("panels.draft.newAgent") : null,
        ].some((value) => value?.toLocaleLowerCase().includes(term));
      });
    }),
  );
  const createChat = useCallback(() => {
    closeConversations();
    newSidebarChat(serverId, workspaceId);
  }, [serverId, workspaceId]);
  return (
    <View style={styles.list}>
      <PressHighlight
        testID="conversations-new-chat"
        accessibilityRole="button"
        onPress={createChat}
        style={[styles.content, styles.touch]}
        highlightStyle={styles.hover}
      >
        <DensityIcon icon={Plus} size="sm" color="foregroundMuted" />
        <Text style={[styles.label, styles.active]}>{t("workbenchIcons.new")}</Text>
      </PressHighlight>
      <View
        accessibilityRole="tablist"
        accessibilityLabel={t("workbenchIcons.allChats")}
        aria-orientation="vertical"
      >
        {filtered.map((chat) => (
          <ChatLink
            key={chat.tabId}
            {...chat}
            serverId={serverId}
            workspaceId={workspaceId}
            active={focused === chat.tabId}
            compact={compact}
          />
        ))}
        {!filtered.length && <Text style={styles.note}>{t("common.empty.noResults")}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  list: { padding: theme.spacing[2], gap: theme.spacing[1] },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
  art: { width: 16, height: 16 },
  selected: { backgroundColor: "rgba(44,142,255,0.13)" },
  hover: { backgroundColor: theme.colors.surfaceSidebarHover },
  content: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 38,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
  },
  touch: { minHeight: 44 },
  label: {
    flex: 1,
    minWidth: 0,
    fontSize: theme.fontSize.base,
    color: theme.colors.foregroundMuted,
  },
  active: { color: theme.colors.accentBright },
}));
