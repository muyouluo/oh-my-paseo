import FilePenLine from "lucide-react-native/icons/file-pen-line";
import Plus from "lucide-react-native/icons/plus";
import { generateDraftId } from "@/stores/draft-keys";
import { memo, useCallback, useMemo, useState, useSyncExternalStore } from "react";
import {
  getWorkspaceArchiveUndoArchivedAgentIds,
  subscribeWorkspaceArchiveIntents,
} from "@/contexts/session-workspace-upserts";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useShallow } from "zustand/react/shallow";
import { ChatActions } from "./chat-actions";
import { CornerStatus } from "./project-leading-visual";
import { ChatGlyph } from "@/workbench-icons/identity";
import { ContextMenuTrigger } from "@/components/ui/context-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { isHoverPointer } from "@/components/ui/menu/menu-pointer";
import type { PointerEvent } from "react-native";
import { PressHighlight } from "@/components/ui/press-highlight";
import { DensityIcon } from "@/components/ui/density-icon";
import { useIsCompactFormFactor } from "@/constants/layout";
import { SIDEBAR_CONTENT_END_INSET } from "./sidebar-metrics";
import { bySizing } from "@/components/ui/control-geometry";
import type { SidebarWorkspaceEntry } from "@/hooks/use-sidebar-workspaces-list";
import { resolveAgentLabel } from "@/panels/tab-labels";
import { useCreateFlowStore } from "@/stores/create-flow-store";
import { useSessionStore } from "@/stores/session-store";
import {
  collectAllTabs,
  findPaneById,
  useWorkspaceLayoutStore,
} from "@/stores/workspace-layout-store";
import { type SidebarStateBucket, deriveSidebarStateBucket } from "@/utils/sidebar-agent-state";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { workspaceAutoOpenAgentIds } from "@/workspace-tabs/agent-visibility";
import { useSidebarCollapsedSectionsStore } from "@/stores/sidebar-collapsed-sections-store";
import { SidebarGroupChevron, sidebarGroupStyles } from "./sidebar-group-header";
import {
  sidebarAutoOpenIds,
  workspaceChats,
  workspaceRowStatus,
  type WorkspaceChatLink,
} from "./workspace-chats";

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
  const { title, provider, bucket, model } = useSessionStore(
    useShallow((state) => {
      const session = state.sessions[serverId];
      const agent = agentId
        ? (session?.agents.get(agentId) ?? session?.agentDetails.get(agentId))
        : null;
      return {
        title: resolveAgentLabel(agent?.title),
        provider: agent?.provider ?? "",
        model: agent?.model,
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

  const [hover, setHover] = useState(false);
  const enter = useCallback((e: PointerEvent) => {
    if (isHoverPointer(e)) setHover(true);
  }, []);
  const leave = useCallback(() => setHover(false), []);
  const select = useCallback(() => {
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
    <View
      onPointerEnter={enter}
      onPointerLeave={leave}
      style={[styles.row, hover && styles.hover, active && styles.selected]}
    >
      <ChatActions
        serverId={serverId}
        workspaceId={workspaceId}
        agentId={agentId ?? undefined}
        title={label}
        tabId={tabId}
        hover={hover && !compact}
      >
        <Tooltip delayDuration={550} enabledOnDesktop={!!agentId}>
          <TooltipTrigger asChild>
            <View style={styles.hit}>
              <ContextMenuTrigger
                testID={`sidebar-chat-${tabId}`}
                accessibilityRole="tab"
                accessibilityLabel={state ? `${label}, ${t(state)}` : label}
                accessibilityState={selection}
                aria-selected={active}
                onPress={select}
                style={[styles.content, compact && styles.touch]}
                highlightStyle={styles.hover}
              >
                {glyph}
                <Text numberOfLines={1} style={[styles.label, active && styles.active]}>
                  {label}
                </Text>
              </ContextMenuTrigger>
            </View>
          </TooltipTrigger>
          <TooltipContent side="right">
            <Text style={styles.tooltip}>
              {[label, [provider, model].filter(Boolean).join(" · ")].filter(Boolean).join("\n")}
            </Text>
          </TooltipContent>
        </Tooltip>
      </ChatActions>
    </View>
  );
});

// Read the existing layout for this row only. An inactive workspace keeps its children
// without highlighting the tab that was focused the last time the user visited it.
export function useWorkspaceChats(workspace: SidebarWorkspaceEntry, selected: boolean) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const { workspaceKey, serverId, workspaceId } = workspace;
  const { layout, hidden, pinned } = useWorkspaceLayoutStore(
    useShallow((state) => ({
      layout: state.layoutByWorkspace[workspaceKey],
      hidden: state.hiddenAgentIdsByWorkspace[workspaceKey],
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
  const chats = useMemo(
    () => workspaceChats(currentTabs, autoOpen, hidden),
    [currentTabs, autoOpen, hidden],
  );
  const focused =
    selected && layout
      ? (findPaneById(layout.root, layout.focusedPaneId)?.focusedTabId ?? null)
      : null;
  const collapsed = useSidebarCollapsedSectionsStore((state) =>
    state.collapsedChatWorkspaceKeys.has(workspaceKey),
  );
  const toggle = useSidebarCollapsedSectionsStore((state) => state.toggleWorkspaceChatsCollapsed);
  const onToggle = useCallback(() => toggle(workspaceKey), [toggle, workspaceKey]);
  const label = workspace.name + ", " + t("workspace.tabs.switcher.title");
  const createChat = useCallback(() => {
    if (collapsed) toggle(workspaceKey);
    navigateToWorkspace({
      serverId,
      workspaceId,
      target: { kind: "draft", draftId: generateDraftId() },
    });
  }, [collapsed, serverId, workspaceId, toggle, workspaceKey]);
  const hasChats = chats.length > 0;
  const expandedChats = hasChats && !collapsed;
  const badge = useSessionStore((state) => {
    const session = state.sessions[serverId];
    const independent = session?.workspaces.get(workspaceId)?.terminalStatus ?? "done";
    const visible = new Set<SidebarStateBucket>();
    for (const { target } of chats) {
      if (target.kind !== "agent") continue;
      const agent =
        session?.agents.get(target.agentId) ?? session?.agentDetails.get(target.agentId);
      if (agent)
        visible.add(
          deriveSidebarStateBucket({
            ...agent,
            pendingPermissionCount: agent.pendingPermissions.length,
          }),
        );
    }
    return workspaceRowStatus(
      workspace.statusBucket,
      visible,
      expandedChats,
      independent,
      workspace.hasRunningScripts,
    );
  });
  const list = useMemo(
    () =>
      expandedChats ? (
        <View style={[sidebarGroupStyles.children, styles.tree]} testID="sidebar-open-chats">
          <View accessibilityRole="tablist" accessibilityLabel={label} aria-orientation="vertical">
            {chats.map((chat) => (
              <ChatLink
                key={chat.tabId}
                serverId={serverId}
                workspaceId={workspaceId}
                tabId={chat.tabId}
                target={chat.target}
                active={focused === chat.tabId}
                compact={compact}
              />
            ))}
          </View>
        </View>
      ) : null,
    [expandedChats, label, chats, serverId, workspaceId, focused, compact],
  );
  return {
    chatSelected: expandedChats && chats.some((c) => c.tabId === focused),
    rowBucket: badge,
    expanded: hasChats ? !collapsed : undefined,
    onToggle: hasChats ? onToggle : undefined,
    createChat,
    list,
  };
}

// Only the add button intercepts a press. The chevron belongs to the row underneath.
export function WorkspaceChatControls({
  workspace,
  expanded,
  showAdd,
  onAdd,
}: {
  workspace: SidebarWorkspaceEntry;
  expanded: boolean | undefined;
  showAdd: boolean;
  onAdd: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View pointerEvents="box-none" style={styles.controls}>
      {showAdd ? (
        <PressHighlight
          accessibilityRole="button"
          accessibilityLabel={t("workspace.tabs.actions.newAgent") + " · " + workspace.name}
          testID={`sidebar-new-chat-${workspace.workspaceKey}`}
          onPress={onAdd}
          style={styles.addChat}
          highlightStyle={styles.hover}
        >
          <DensityIcon icon={Plus} color="foregroundMuted" size="sm" />
        </PressHighlight>
      ) : null}
      <View pointerEvents="none" style={styles.chevron}>
        <SidebarGroupChevron
          hidden={expanded === undefined}
          collapsed={!expanded}
          testID={`sidebar-chats-chevron-${workspace.workspaceKey}`}
        />
      </View>
    </View>
  );
}

const addWidth = { pointer: 26, touch: 44 };
const chevronWidth = { pointer: 28, touch: 44 };

export const chatRowStyles = StyleSheet.create({
  // Reserve both controls so revealing the add button never shifts a title or timestamp.
  inset: {
    paddingRight: bySizing({
      pointer: SIDEBAR_CONTENT_END_INSET + addWidth.pointer + chevronWidth.pointer,
      touch: SIDEBAR_CONTENT_END_INSET + addWidth.touch + chevronWidth.touch,
    }),
  },
});

const styles = StyleSheet.create((theme) => ({
  controls: {
    position: "absolute",
    top: 0,
    bottom: theme.spacing[0.5],
    right: 0,
    flexDirection: "row",
    alignItems: "stretch",
  },
  addChat: {
    width: bySizing(addWidth),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.lg,
  },
  chevron: {
    width: bySizing(chevronWidth),
    paddingRight: SIDEBAR_CONTENT_END_INSET,
    justifyContent: "center",
  },
  tree: {
    marginVertical: theme.spacing[1],
  },
  row: {
    borderRadius: theme.borderRadius.lg,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 1,
  },
  hit: { flex: 1, minWidth: 0 },
  art: { width: 16, height: 16 },
  selected: { backgroundColor: "rgba(44,142,255,0.13)" },
  tooltip: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm, maxWidth: 360 },
  hover: { backgroundColor: theme.colors.surfaceSidebarHover },
  content: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 30,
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
