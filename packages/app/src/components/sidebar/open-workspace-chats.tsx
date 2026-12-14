import FilePenLine from "lucide-react-native/icons/file-pen-line";
import Plus from "lucide-react-native/icons/plus";
import { generateDraftId } from "@/stores/draft-keys";
import { memo, useCallback, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useShallow } from "zustand/react/shallow";
import { useProviderIcon } from "@/components/provider-icons";
import { PressHighlight } from "@/components/ui/press-highlight";
import { DensityIcon } from "@/components/ui/density-icon";
import { useIsCompactFormFactor } from "@/constants/layout";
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
import { deriveSidebarStateBucket } from "@/utils/sidebar-agent-state";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { workspaceAutoOpenAgentIds } from "@/workspace-tabs/agent-visibility";
import { useSidebarCollapsedSectionsStore } from "@/stores/sidebar-collapsed-sections-store";
import { SidebarGroupChevron, sidebarGroupStyles } from "./sidebar-group-header";
import { sidebarAutoOpenIds, workspaceChats, type WorkspaceChatLink } from "./workspace-chats";

const status = {
  running: { color: "statusDotRunning", label: "sidebar.statusBucket.working" },
  waiting: { color: "statusDotRunning", label: "sidebar.statusBucket.waiting" },
  needs_input: { color: "statusDotWarning", label: "sidebar.statusBucket.needsInput" },
  failed: { color: "statusDotDanger", label: "sidebar.statusBucket.failed" },
  attention: { color: "statusDotRunning", label: "sidebar.statusBucket.readyToReview" },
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
  const Icon = useProviderIcon(provider, serverId);
  const [hover, setHover] = useState(false);
  const enter = useCallback(() => setHover(true), []);
  const leave = useCallback(() => setHover(false), []);
  const select = useCallback(() => {
    navigateToWorkspace({ serverId, workspaceId, target });
  }, [serverId, workspaceId, target]);
  const selection = useMemo(() => ({ selected: active }), [active]);
  const state = bucket && bucket !== "done" ? status[bucket] : null;
  const label = title ?? t(agentId ? "workspace.tabs.fallback.agent" : "panels.draft.newAgent");
  return (
    <View onPointerEnter={enter} onPointerLeave={leave} style={[styles.row, hover && styles.hover]}>
      <PressHighlight
        testID={`sidebar-chat-${tabId}`}
        accessibilityRole="tab"
        accessibilityLabel={state ? `${label}, ${t(state.label)}` : label}
        accessibilityState={selection}
        aria-selected={active}
        onPress={select}
        style={[styles.content, compact && styles.touch]}
        highlightStyle={styles.hover}
      >
        <DensityIcon
          icon={agentId ? Icon : FilePenLine}
          size="sm"
          color={active ? "accentBright" : "foregroundMuted"}
        />
        <Text numberOfLines={1} style={[styles.label, active && styles.active]}>
          {label}
        </Text>
        {state ? <View style={styles.status(state.color)} /> : null}
      </PressHighlight>
    </View>
  );
});

// Read the existing layout for this row only. An inactive workspace keeps its children
// without highlighting the tab that was focused the last time the user visited it.
export function OpenWorkspaceChats({
  workspace,
  selected,
  children,
}: {
  workspace: SidebarWorkspaceEntry;
  selected: boolean;
  children: ReactNode;
}) {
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
  const autoOpen = useCreateFlowStore(
    useShallow((state) => sidebarAutoOpenIds(tabs, directory, serverId, state.pendingByDraftId)),
  );
  const currentTabs = useSessionStore(
    useShallow((state) => {
      const session = state.sessions[serverId];
      if (!session?.hasHydratedAgents || !tabs.length) return tabs;
      return tabs.filter(({ target }) => {
        if (target.kind !== "agent") return true;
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
  return (
    <ChatGroup workspace={workspace} chats={chats} focused={focused}>
      {children}
    </ChatGroup>
  );
}

function ChatGroup({
  workspace,
  chats,
  focused,
  children,
}: {
  workspace: SidebarWorkspaceEntry;
  chats: WorkspaceChatLink[];
  focused: string | null;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const { workspaceKey, serverId, workspaceId } = workspace;
  const collapsed = useSidebarCollapsedSectionsStore((state) =>
    state.collapsedChatWorkspaceKeys.has(workspaceKey),
  );
  const toggle = useSidebarCollapsedSectionsStore((state) => state.toggleWorkspaceChatsCollapsed);
  const onToggle = useCallback(() => toggle(workspaceKey), [toggle, workspaceKey]);
  const expanded = useMemo(() => ({ expanded: !collapsed }), [collapsed]);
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
  if (!hasChats && compact) return children;
  // Siblings: disclosing a group must never activate the workspace, drag it or open its preview.
  return (
    <>
      <View style={styles.groupRow}>
        <View style={styles.workspace}>{children}</View>
        {!compact ? (
          <PressHighlight
            accessibilityRole="button"
            accessibilityLabel={t("workspace.tabs.actions.newAgent") + " · " + workspace.name}
            testID={`sidebar-new-chat-${workspaceKey}`}
            onPress={createChat}
            style={styles.addChat}
            highlightStyle={styles.hover}
          >
            <DensityIcon icon={Plus} color="foregroundMuted" size="sm" />
          </PressHighlight>
        ) : null}
        {hasChats ? (
          <PressHighlight
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={expanded}
            aria-expanded={!collapsed}
            testID={`sidebar-chats-toggle-${workspaceKey}`}
            onPress={onToggle}
            style={styles.toggle}
            highlightStyle={styles.hover}
          >
            <SidebarGroupChevron
              collapsed={collapsed}
              testID={`sidebar-chats-chevron-${workspaceKey}`}
            />
          </PressHighlight>
        ) : null}
      </View>
      {hasChats && !collapsed ? (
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
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  groupRow: { flexDirection: "row", alignItems: "stretch" },
  workspace: { flex: 1, minWidth: 0 },
  addChat: {
    width: bySizing({ pointer: 26, touch: 44 }),
    alignItems: "center",
    justifyContent: "center",
    marginBottom: theme.spacing[0.5],
    borderRadius: theme.borderRadius.lg,
  },
  toggle: {
    width: bySizing({ pointer: 28, touch: 44 }),
    paddingRight: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    marginBottom: theme.spacing[0.5],
    justifyContent: "center",
  },
  tree: {
    marginVertical: theme.spacing[1],
  },
  row: { borderRadius: theme.borderRadius.lg, overflow: "hidden" },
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
  active: { color: theme.colors.accentBright, fontWeight: theme.fontWeight.medium },
  status: (color: (typeof status)[keyof typeof status]["color"]) => ({
    width: 6,
    height: 6,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors[color],
  }),
}));
