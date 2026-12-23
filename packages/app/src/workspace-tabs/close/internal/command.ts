import { getOpenAgentTabLabel } from "@getpaseo/protocol/agent-labels";
import { getOrCreateClientId } from "@/utils/client-id";
import type { QueryClient } from "@tanstack/react-query";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import { createStore } from "zustand/vanilla";
import { getDesktopHost } from "@/desktop/host";
import { removeResidentBrowserWebview } from "@/desktop/browser/resident-webviews";
import { useBrowserStore } from "@/desktop/browser/store";
import { i18n } from "@/i18n/i18next";
import { getWorkspacePanelAttributes } from "@/panels/panel-instance-attributes";
import { panelResourceKey, panelSupportsHost } from "@/panels/panel-manifest";
import {
  buildHostTerminalsQueryKey,
  removeTerminalFromPayload,
  type ListTerminalsPayload,
} from "@/screens/workspace/terminals/state";
import type { WorkspaceTabDescriptor } from "@/screens/workspace/workspace-tabs-types";
import { buildDraftStoreKey } from "@/stores/draft-keys";
import { hasUnsavedDraft, useDraftStore, flushDraftPersistStorage } from "@/stores/draft-store";
import { useSessionStore, type Agent } from "@/stores/session-store";
import {
  canDismissPaneInLayout,
  collectAllTabs,
  findPaneById,
  findPaneContainingTab,
  FOCUSED_PANE_PLACEMENT,
  selectExplorerSidebarPaneId,
  useWorkspaceLayoutStore,
  type CloseWorkspaceTabTarget,
} from "@/stores/workspace-layout-store";
import { resolveCloseAgentTabPolicy } from "@/subagents/policies";
import type { ConfirmDialogInput } from "@/utils/confirm-dialog";
import { parseWorkspaceTabPersistenceKey, type WorkspaceTabTarget } from "@/workspace-tabs/model";
import {
  buildBulkCloseConfirmationMessage,
  classifyBulkClosableTabs,
  closeBulkWorkspaceTabs,
  type BulkCloseConfirmationLabels,
} from "./bulk";
import {
  createClosedWorkspaceTabsStore,
  isRecoverableClosedTabTarget,
  type ClosedWorkspaceTabEntry,
} from "./closed-tabs";

/** What closing a tab needs from the app around it. */
export interface WorkspaceTabClosePorts {
  confirm: (input: ConfirmDialogInput) => Promise<boolean>;
  reportError: (message: string) => void;
  getClient: (
    serverId: string,
  ) => Pick<DaemonClient, "killTerminal" | "closeItems" | "updateAgent"> | null;
  queryClient: QueryClient;
}

/** Which neighbours of a tab are being closed together; picks the prompt's title. */
export type BulkCloseScope = "left" | "right" | "others";

export type ClosingWorkspaceTabs = Readonly<Record<string, ReadonlySet<string> | undefined>>;

const BULK_CLOSE_PROMPTS = {
  left: {
    titleKey: "workspace.tabs.confirmations.closeTabsLeftTitle",
    logLabel: "to the left",
  },
  right: {
    titleKey: "workspace.tabs.confirmations.closeTabsRightTitle",
    logLabel: "to the right",
  },
  others: {
    titleKey: "workspace.tabs.confirmations.closeOtherTabsTitle",
    logLabel: "from close other tabs",
  },
  pane: {
    titleKey: "workspace.tabs.confirmations.closePaneTitle",
    logLabel: "from pane close",
  },
} as const;

const BULK_CLOSE_LABELS: BulkCloseConfirmationLabels = {
  terminalsAndTabs: (counts) =>
    i18n.t("workspace.tabs.confirmations.bulk.terminalsAndTabs", counts),
  terminals: (counts) => i18n.t("workspace.tabs.confirmations.bulk.terminals", counts),
  tabs: (counts) => i18n.t("workspace.tabs.confirmations.bulk.tabs", counts),
};

function getAgent(serverId: string, agentId: string): Agent | null {
  const session = useSessionStore.getState().sessions[serverId];
  return session?.agents?.get(agentId) ?? session?.agentDetails?.get(agentId) ?? null;
}

function getAgentClosePolicy(serverId: string, agentId: string) {
  const agent = getAgent(serverId, agentId);
  const parentAgent = agent?.parentAgentId
    ? (getAgent(serverId, agent.parentAgentId) ?? undefined)
    : undefined;
  return {
    agent,
    policy: resolveCloseAgentTabPolicy(agent, parentAgent),
  };
}

function captureTabSnapshot(
  workspaceKey: string,
  tabId: string,
): { paneId: string; index: number; afterTabId?: string; tabState?: JsonValue } {
  const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
  if (!layout) return { paneId: "", index: 0 };
  const tab = collectAllTabs(layout.root).find((candidate) => candidate.tabId === tabId);
  const pane = findPaneContainingTab(layout.root, tabId);
  if (!pane) {
    return {
      paneId: "",
      index: 0,
      ...(tab?.state !== undefined ? { tabState: tab.state } : {}),
    };
  }
  const index = pane.tabIds.indexOf(tabId);
  if (index < 0) {
    return {
      paneId: pane.id,
      index: 0,
      ...(tab?.state !== undefined ? { tabState: tab.state } : {}),
    };
  }
  const afterTabId = index > 0 ? pane.tabIds[index - 1] : undefined;
  return {
    paneId: pane.id,
    index,
    ...(afterTabId ? { afterTabId } : {}),
    ...(tab?.state !== undefined ? { tabState: tab.state } : {}),
  };
}

function getLayoutTabs(workspaceKey: string): WorkspaceTabDescriptor[] {
  const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
  if (!layout) {
    return [];
  }
  return collectAllTabs(layout.root).map((tab) => {
    const descriptor: WorkspaceTabDescriptor = {
      key: tab.tabId,
      tabId: tab.tabId,
      kind: tab.target.kind,
      target: tab.target,
    };
    if (tab.state !== undefined) {
      descriptor.state = tab.state;
    }
    return descriptor;
  });
}

function pickTabs(workspaceKey: string, tabIds: readonly string[]): WorkspaceTabDescriptor[] {
  const tabsById = new Map(getLayoutTabs(workspaceKey).map((tab) => [tab.tabId, tab]));
  return tabIds.flatMap((tabId) => {
    const tab = tabsById.get(tabId);
    return tab ? [tab] : [];
  });
}

function isDraftModified(serverId: string, target: WorkspaceTabTarget | undefined): boolean {
  if (target?.kind !== "draft") return false;
  const draftKey = buildDraftStoreKey({ serverId, agentId: "", draftId: target.draftId });
  useDraftStore.getState().flushDraftText(draftKey);
  return hasUnsavedDraft(useDraftStore.getState(), draftKey);
}

/** Removes tabs atomically from layout and releases client-side draft/browser resources. */
function removeTabsBatch(
  workspaceKey: string,
  serverId: string,
  targets: ReadonlyArray<{ tabId: string; target: WorkspaceTabTarget }>,
): Set<string> {
  const existingById = new Map(getLayoutTabs(workspaceKey).map((tab) => [tab.tabId, tab.target]));
  const sheets = useWorkspaceLayoutStore.getState().sheetsByWorkspace[workspaceKey] ?? [];
  for (const sheet of sheets) {
    existingById.set(sheet.tab.tabId, sheet.tab.target);
  }

  const closedIds = new Set<string>();
  const layoutTargets: CloseWorkspaceTabTarget[] = [];
  const draftsToClear: string[] = [];

  for (const { tabId, target } of targets) {
    if (target.kind === "draft") {
      const current = existingById.get(tabId);
      // The draft can become an agent while the discard prompt is open.
      if (current?.kind !== "draft" || current.draftId !== target.draftId) continue;
      draftsToClear.push(target.draftId);
    }
    if (target.kind === "browser") {
      const { browserId } = target;
      useBrowserStore.getState().removeBrowser(browserId);
      removeResidentBrowserWebview(browserId);
      void getDesktopHost()?.browser?.unregisterWorkspaceBrowser?.(browserId);
    }
    closedIds.add(tabId);
    layoutTargets.push({
      tabId,
      unpinAgent: target.kind === "agent",
      hideAgent: target.kind === "agent",
    });
  }

  if (layoutTargets.length > 0) {
    useWorkspaceLayoutStore.getState().closeTabs(workspaceKey, layoutTargets);
  }

  if (draftsToClear.length > 0) {
    const drafts = useDraftStore.getState();
    for (const draftId of draftsToClear) {
      const draftKey = buildDraftStoreKey({ serverId, agentId: "", draftId });
      drafts.clearDraftInput({ draftKey, lifecycle: "abandoned" });
      drafts.clearDraftMetadata({ draftKey });
    }
  }

  return closedIds;
}

function removeTab(
  workspaceKey: string,
  serverId: string,
  tabId: string,
  target: WorkspaceTabTarget,
): boolean {
  return removeTabsBatch(workspaceKey, serverId, [{ tabId, target }]).has(tabId);
}

export function createWorkspaceTabClose(ports: WorkspaceTabClosePorts) {
  const closing = createStore<ClosingWorkspaceTabs>(() => ({}));
  const closedTabs = createClosedWorkspaceTabsStore();

  function isTargetOpenInWorkspace(workspaceKey: string, target: WorkspaceTabTarget): boolean {
    const state = useWorkspaceLayoutStore.getState();
    const resourceKey = panelResourceKey(target);
    const layout = state.layoutByWorkspace[workspaceKey];
    if (
      layout &&
      collectAllTabs(layout.root).some((tab) => panelResourceKey(tab.target) === resourceKey)
    ) {
      return true;
    }
    const sheets = state.sheetsByWorkspace[workspaceKey] ?? [];
    return sheets.some((sheet) => panelResourceKey(sheet.tab.target) === resourceKey);
  }

  function resolveReopenPlacement(workspaceKey: string, entry: ClosedWorkspaceTabEntry) {
    const state = useWorkspaceLayoutStore.getState();
    const layout = state.layoutByWorkspace[workspaceKey];
    const explorerSidebarPaneId = selectExplorerSidebarPaneId(state, workspaceKey);
    const originalPane = layout && entry.paneId ? findPaneById(layout.root, entry.paneId) : null;
    const targetHost = originalPane?.id === explorerSidebarPaneId ? "explorer" : "main";
    const canUseOriginalPane = Boolean(
      originalPane && panelSupportsHost(entry.target.kind, targetHost),
    );
    return {
      canUseOriginalPane,
      isExplorerPane: Boolean(canUseOriginalPane && originalPane?.id === explorerSidebarPaneId),
      placement: canUseOriginalPane
        ? { mode: "pane" as const, paneId: entry.paneId }
        : FOCUSED_PANE_PLACEMENT,
      insertionPosition: canUseOriginalPane
        ? {
            ...(entry.afterTabId ? { afterTabId: entry.afterTabId } : {}),
            atIndex: entry.index,
          }
        : undefined,
    };
  }

  function restoreEntry(workspaceKey: string, entry: ClosedWorkspaceTabEntry): void {
    const { isExplorerPane, placement, insertionPosition } = resolveReopenPlacement(
      workspaceKey,
      entry,
    );
    const store = useWorkspaceLayoutStore.getState();

    const openedTabId = store.openTab({
      workspaceKey,
      target: entry.target,
      ...(entry.target.kind === "agent" ? { pin: true } : {}),
      intent: "reveal",
      placement,
      insertionPosition,
      ...(entry.tabState !== undefined ? { state: entry.tabState } : {}),
    });
    if (openedTabId && entry.tabState !== undefined) {
      store.setTabState(workspaceKey, openedTabId, entry.tabState);
    }
    if (isExplorerPane && store.layoutMode !== "compact") {
      store.showExplorerSidebar(workspaceKey);
    }
  }

  function reopenClosedTab(workspaceKey: string): boolean {
    const identity = parseWorkspaceTabPersistenceKey(workspaceKey);
    if (!identity) return false;

    while (true) {
      const entry = closedTabs.pop(workspaceKey);
      if (!entry) return false;
      if (isTargetOpenInWorkspace(workspaceKey, entry.target)) continue;
      restoreEntry(workspaceKey, entry);
      return true;
    }
  }

  function setClosing(workspaceKey: string, tabId: string, isClosing: boolean): void {
    closing.setState((state) => {
      const tabIds = new Set(state[workspaceKey]);
      if (isClosing) tabIds.add(tabId);
      else tabIds.delete(tabId);
      return { [workspaceKey]: tabIds };
    });
  }

  /** Runs one close per tab at a time; a repeat while it is pending does nothing. */
  async function whileClosing(
    workspaceKey: string,
    tabId: string,
    close: () => Promise<boolean>,
  ): Promise<boolean> {
    if (closing.getState()[workspaceKey]?.has(tabId)) {
      return false;
    }
    setClosing(workspaceKey, tabId, true);
    try {
      return await close();
    } finally {
      setClosing(workspaceKey, tabId, false);
    }
  }

  async function confirmDiscardChanges(
    workspaceKey: string,
    tabId: string,
    draftModified = false,
  ): Promise<boolean> {
    const attributes = getWorkspacePanelAttributes(workspaceKey, tabId);
    if (!attributes.modified && !draftModified) return true;
    const resumePendingSave = attributes.suspendPendingSave?.();
    const confirmed = await ports.confirm({
      title: i18n.t("workspace.tabs.confirmations.unsavedTitle"),
      message: i18n.t("workspace.tabs.confirmations.unsavedMessage"),
      confirmLabel: i18n.t("workspace.tabs.confirmations.closeWithoutSaving"),
      cancelLabel: i18n.t("workspace.tabs.confirmations.cancel"),
      destructive: true,
    });
    if (!confirmed) resumePendingSave?.();
    return confirmed;
  }

  async function killTerminal(serverId: string, terminalId: string): Promise<void> {
    const client = ports.getClient(serverId);
    if (!client) {
      throw new Error(i18n.t("workspace.terminal.hostDisconnected"));
    }
    const payload = await client.killTerminal(terminalId);
    if (!payload.success) {
      throw new Error("Unable to close terminal");
    }
  }

  async function closeTerminalTab(input: {
    workspaceKey: string;
    serverId: string;
    tabId: string;
    terminalId: string;
  }): Promise<boolean> {
    const { workspaceKey, serverId, tabId, terminalId } = input;
    const confirmed = await ports.confirm({
      title: i18n.t("workspace.tabs.confirmations.closeTerminalTitle"),
      message: i18n.t("workspace.tabs.confirmations.closeTerminalMessage"),
      confirmLabel: i18n.t("workspace.tabs.confirmations.close"),
      cancelLabel: i18n.t("workspace.tabs.confirmations.cancel"),
      destructive: true,
    });
    if (!confirmed) {
      return false;
    }

    const queryKey = buildHostTerminalsQueryKey(serverId);
    // Only lists holding the terminal are written: a write also bumps a list's update time.
    ports.queryClient.setQueriesData<ListTerminalsPayload>(
      {
        queryKey,
        predicate: (query) =>
          (query.state.data as ListTerminalsPayload | undefined)?.terminals.some(
            (terminal) => terminal.id === terminalId,
          ) ?? false,
      },
      removeTerminalFromPayload(terminalId),
    );
    removeTab(workspaceKey, serverId, tabId, { kind: "terminal", terminalId });

    void killTerminal(serverId, terminalId).catch(
      () => void ports.queryClient.invalidateQueries({ queryKey }),
    );
    return true;
  }

  async function prepareAgentClose(serverId: string, agentId: string): Promise<void> {
    // Never send an archive when releasing a child label, even if it detaches meanwhile.
    if (getAgentClosePolicy(serverId, agentId).policy.kind === "release-label") {
      const client = ports.getClient(serverId);
      if (!client) throw new Error(i18n.t("common.errors.daemonClientUnavailable"));
      const clientId = await getOrCreateClientId();
      await client.updateAgent(agentId, { labels: { [getOpenAgentTabLabel(clientId)]: "false" } });
    }
    useDraftStore.getState().flushDraftText(buildDraftStoreKey({ serverId, agentId }));
    await flushDraftPersistStorage();
  }

  /** Closes one tab after its guards, then releases what it owns. Resolves true once removed. */
  async function closeTab(workspaceKey: string, tabId: string): Promise<boolean> {
    return whileClosing(workspaceKey, tabId, () => closeTabNow(workspaceKey, tabId));
  }

  async function closeTabNow(workspaceKey: string, tabId: string): Promise<boolean> {
    const identity = parseWorkspaceTabPersistenceKey(workspaceKey);
    if (!identity) {
      return false;
    }
    const { serverId } = identity;
    const sheets = useWorkspaceLayoutStore.getState().sheetsByWorkspace[workspaceKey];
    // A sheet is a view over its resource, so dismissing it releases nothing.
    if (sheets?.some((sheet) => sheet.tab.tabId === tabId)) {
      if (!(await confirmDiscardChanges(workspaceKey, tabId))) {
        return false;
      }
      useWorkspaceLayoutStore.getState().closeTab(workspaceKey, tabId);
      return true;
    }

    const tab = getLayoutTabs(workspaceKey).find((candidate) => candidate.tabId === tabId);
    if (
      !tab ||
      !(await confirmDiscardChanges(workspaceKey, tabId, isDraftModified(serverId, tab.target)))
    ) {
      return false;
    }
    const { target } = tab;
    if (target.kind === "terminal") {
      const { terminalId } = target;
      return closeTerminalTab({ workspaceKey, serverId, tabId, terminalId });
    }
    if (target.kind === "agent") {
      try {
        await prepareAgentClose(serverId, target.agentId);
      } catch {
        ports.reportError(i18n.t("workspace.tabs.toasts.failedToCloseAgent"));
        return false;
      }
    }
    const { tabState, ...position } = captureTabSnapshot(workspaceKey, tabId);
    const removed = removeTab(workspaceKey, serverId, tabId, target);
    if (removed && isRecoverableClosedTabTarget(target)) {
      closedTabs.push(workspaceKey, [
        {
          target,
          ...position,
          ...(tabState !== undefined ? { tabState } : {}),
        },
      ]);
    }
    return removed;
  }

  /** One prompt for the whole set. Resolves false when the user declines it. */
  async function closeTogether(
    workspaceKey: string,
    tabIds: readonly string[],
    prompt: keyof typeof BULK_CLOSE_PROMPTS,
  ): Promise<boolean> {
    const identity = parseWorkspaceTabPersistenceKey(workspaceKey);
    if (!identity) {
      return false;
    }
    const { serverId } = identity;
    const tabsToClose = pickTabs(workspaceKey, tabIds);
    if (tabsToClose.length === 0) {
      return true;
    }
    const { titleKey, logLabel } = BULK_CLOSE_PROMPTS[prompt];

    const groups = classifyBulkClosableTabs(tabsToClose);
    const modifiedCount = tabsToClose.filter(
      (tab) =>
        isDraftModified(serverId, tab.target) ||
        getWorkspacePanelAttributes(workspaceKey, tab.tabId).modified,
    ).length;
    const message = buildBulkCloseConfirmationMessage(groups, BULK_CLOSE_LABELS);
    const confirmed = await ports.confirm({
      title: i18n.t(titleKey),
      message:
        modifiedCount > 0
          ? `${message}\n\n${i18n.t("workspace.tabs.confirmations.bulkUnsaved", { count: modifiedCount })}`
          : message,
      confirmLabel: i18n.t("workspace.tabs.confirmations.close"),
      cancelLabel: i18n.t("workspace.tabs.confirmations.cancel"),
      destructive: true,
    });
    if (!confirmed) {
      return false;
    }

    if (groups.terminalTabs.length > 0) {
      const terminalIds = new Set(groups.terminalTabs.map((item) => item.terminalId));
      const terminalsQueryKey = buildHostTerminalsQueryKey(serverId);
      ports.queryClient.setQueriesData<ListTerminalsPayload>(
        {
          queryKey: terminalsQueryKey,
          predicate: (query) =>
            (query.state.data as ListTerminalsPayload | undefined)?.terminals.some((t) =>
              terminalIds.has(t.id),
            ) ?? false,
        },
        (payload) => {
          let next = payload;
          for (const terminalId of terminalIds) {
            next = removeTerminalFromPayload(terminalId)(next);
          }
          return next;
        },
      );
    }

    // Keep the original order on the reopen stack, including a mix of tools and chats.
    // Only successfully prepared tabs can be removed from the local layout.
    const ready = new Set<string>();
    await closeBulkWorkspaceTabs({
      client: ports.getClient(serverId),
      groups,
      closeTab: async (tabId, action) => {
        await whileClosing(workspaceKey, tabId, async () => {
          await action();
          return true;
        });
      },
      closeLayoutOnlyAgent: (agentId) => prepareAgentClose(serverId, agentId),
      closeWorkspaceTabWithCleanup: ({ tabId }) => {
        ready.add(tabId);
      },
      logLabel,
      warn: (warning, payload) => {
        console.warn(warning, payload);
      },
    });

    const targets = tabsToClose.filter((tab) => ready.has(tab.tabId));
    const snapshots = targets.map(({ tabId, target }) => ({
      tabId,
      target,
      ...captureTabSnapshot(workspaceKey, tabId),
    }));
    const closed = removeTabsBatch(workspaceKey, serverId, targets);
    closedTabs.push(
      workspaceKey,
      snapshots.flatMap(({ tabId, ...snapshot }) => (closed.has(tabId) ? [snapshot] : [])),
    );
    const remaining = pickTabs(workspaceKey, tabIds);
    if (remaining.some(({ target }) => target.kind === "agent")) {
      ports.reportError(i18n.t("workspace.tabs.toasts.failedToCloseAgent"));
    }
    return remaining.length === 0;
  }

  function closeTabs(
    workspaceKey: string,
    tabIds: readonly string[],
    scope: BulkCloseScope,
  ): Promise<boolean> {
    return closeTogether(workspaceKey, tabIds, scope);
  }

  /** Closes a pane and its tabs behind one prompt. Resolves true once the pane is gone. */
  async function closePane(workspaceKey: string, paneId: string): Promise<boolean> {
    const state = useWorkspaceLayoutStore.getState();
    const layout = state.layoutByWorkspace[workspaceKey];
    if (!layout) {
      return false;
    }
    const pane = findPaneById(layout.root, paneId);
    // Ask before tearing anything down. The layout refuses to dismiss the final
    // visible pane, and discovering that after closing its tabs would cost the
    // user the tabs and leave the pane standing.
    const explorerSidebarPaneId = selectExplorerSidebarPaneId(state, workspaceKey);
    if (!pane || !canDismissPaneInLayout(layout, paneId, explorerSidebarPaneId)) {
      return false;
    }
    if (!(await closeTogether(workspaceKey, pane.tabIds, "pane"))) {
      return false;
    }
    useWorkspaceLayoutStore.getState().closePane(workspaceKey, paneId);
    return true;
  }

  return {
    closing,
    closedTabs: closedTabs.store,
    closeTab,
    closeTabs,
    closePane,
    reopenClosedTab,
  };
}
