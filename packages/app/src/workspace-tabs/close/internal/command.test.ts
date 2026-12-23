import { buildDraftStoreKey } from "@/stores/draft-keys";
import { useDraftStore } from "@/stores/draft-store";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PARENT_AGENT_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import { useBrowserStore } from "@/desktop/browser/store";
import { setPanelInstanceAttributes } from "@/panels/panel-instance-attributes";
import { buildTerminalsQueryKey } from "@/screens/workspace/terminals/state";
import { useSessionStore, type Agent } from "@/stores/session-store";
import {
  collectAllPanes,
  collectAllTabs,
  useWorkspaceLayoutStore,
} from "@/stores/workspace-layout-store";
import { seedSessionHosts } from "@/test/seed-session";
import type { ConfirmDialogInput } from "@/utils/confirm-dialog";
import type { WorkspaceTabTarget } from "@/workspace-tabs/model";
import { workspaceRef } from "@/workspace/ref";
import { createWorkspaceTabClose } from "./command";

const SERVER_ID = "server-close";
const WORKSPACE_ID = "workspace-1";
const WORKSPACE = workspaceRef(SERVER_ID, WORKSPACE_ID);
const WORKSPACE_KEY = WORKSPACE.key;
const TERMINALS_KEY = buildTerminalsQueryKey(SERVER_ID, "/repo", WORKSPACE_ID);

/** An in-memory daemon that records the requests a close makes. */
function createFakeDaemon() {
  const requests: unknown[][] = [];
  const daemon = {
    requests,
    killSucceeds: true,
    async killTerminal(terminalId: string) {
      requests.push(["killTerminal", terminalId]);
      return { terminalId, success: daemon.killSucceeds, requestId: "kill" };
    },
    async archiveAgent(agentId: string) {
      requests.push(["archiveAgent", agentId]);
      return { archivedAt: "2026-11-01T00:00:00.000Z" };
    },
    async updateAgent(agentId: string, updates: { labels?: Record<string, string> }) {
      requests.push(["updateAgent", agentId, Object.values(updates.labels ?? {})]);
    },
    async closeItems(items: { agentIds?: string[]; terminalIds?: string[] }) {
      requests.push(["closeItems", items]);
      return { agents: [], terminals: [], requestId: "close-items" };
    },
  };
  return daemon;
}

/** A dialog the test answers, either ahead of time or while it is still open. */
function createFakeDialog() {
  const prompts: ConfirmDialogInput[] = [];
  const answers: Array<boolean | Promise<boolean>> = [];
  return {
    prompts,
    answer(...next: Array<boolean | Promise<boolean>>) {
      answers.push(...next);
    },
    async confirm(input: ConfirmDialogInput): Promise<boolean> {
      prompts.push(input);
      const next = answers.shift();
      if (next === undefined) throw new Error(`Unexpected prompt: ${input.title}`);
      return next;
    },
  };
}

function setup() {
  let daemon = createFakeDaemon();
  const dialog = createFakeDialog();
  const errors: string[] = [];
  const queryClient = new QueryClient();
  let connected = true;
  useSessionStore.getState().updateSessionClient(SERVER_ID, daemon as unknown as DaemonClient);
  const tabs = createWorkspaceTabClose({
    confirm: dialog.confirm,
    reportError: (message) => errors.push(message),
    getClient: () => (connected ? (daemon as unknown as DaemonClient) : null),
    queryClient,
  });
  return {
    ...tabs,
    daemon,
    dialog,
    errors,
    queryClient,
    switchDaemon: () => {
      daemon = createFakeDaemon();
      return daemon;
    },
    disconnect: () => {
      connected = false;
    },
  };
}

function open(target: WorkspaceTabTarget): string {
  const tabId = useWorkspaceLayoutStore
    .getState()
    .openTab({ workspaceKey: WORKSPACE_KEY, target, intent: "reveal" });
  if (!tabId) throw new Error("Tab did not open");
  return tabId;
}

function openTabIds(): string[] {
  const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[WORKSPACE_KEY];
  return collectAllTabs(layout.root).map((tab) => tab.tabId);
}

function seedAgent(id: string, overrides: Partial<Agent> = {}): void {
  const parentAgentId = overrides.parentAgentId ?? null;
  const agent: Agent = {
    serverId: SERVER_ID,
    id,
    provider: "codex",
    status: "idle",
    createdAt: new Date("2026-04-01T03:00:00.000Z"),
    updatedAt: new Date("2026-04-01T03:00:00.000Z"),
    lastUserMessageAt: null,
    lastActivityAt: new Date("2026-04-01T03:00:00.000Z"),
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: true,
      supportsMcpServers: true,
      supportsReasoningStream: true,
      supportsToolInvocations: true,
    },
    currentModeId: null,
    availableModes: [],
    pendingPermissions: [],
    persistence: null,
    title: id,
    cwd: "/repo",
    workspaceId: WORKSPACE_ID,
    model: null,
    parentAgentId,
    labels: {
      ...(parentAgentId ? { [PARENT_AGENT_ID_LABEL]: parentAgentId } : {}),
      ...overrides.labels,
    },
    archivedAt: null,
    turn: { phase: "idle", cancellationRequestId: null },
    ...overrides,
    ...(overrides.labels || parentAgentId
      ? {
          labels: {
            ...(parentAgentId ? { [PARENT_AGENT_ID_LABEL]: parentAgentId } : {}),
            ...overrides.labels,
          },
        }
      : {}),
  };
  useSessionStore
    .getState()
    .setAgents(SERVER_ID, (current) => new Map(current).set(agent.id, agent));
}

function setModified(tabId: string, suspendPendingSave?: () => () => void): void {
  setPanelInstanceAttributes(
    { workspace: WORKSPACE, tabId },
    { modified: true, suspendPendingSave },
  );
}

beforeEach(() => {
  useSessionStore.setState((state) => ({ ...state, sessions: {} }));
  seedSessionHosts([SERVER_ID]);
  useWorkspaceLayoutStore.setState({
    layoutMode: "split-panes",
    sheetsByWorkspace: {},
    layoutByWorkspace: {},
    explorerSidebarPaneIdByWorkspace: {},
    sidePaneIdByWorkspace: {},
    hiddenAgentIdsByWorkspace: {},
    pinnedAgentIdsByWorkspace: {},
  });
});

afterEach(() => {
  const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[WORKSPACE_KEY];
  for (const tab of layout ? collectAllTabs(layout.root) : []) {
    setPanelInstanceAttributes({ workspace: WORKSPACE, tabId: tab.tabId }, { modified: false });
  }
  seedSessionHosts([]);
  useDraftStore.setState({ drafts: {} });
});

describe("closing a tab with no guard", () => {
  it("closes an unmodified file tab without asking or calling the daemon", async () => {
    const { closeTab, dialog, daemon } = setup();
    const tabId = open({ kind: "file", path: "src/a.ts" });

    await expect(closeTab(WORKSPACE_KEY, tabId)).resolves.toBe(true);

    expect(openTabIds()).not.toContain(tabId);
    expect(dialog.prompts).toEqual([]);
    expect(daemon.requests).toEqual([]);
  });

  it("does nothing for a tab that is not open", async () => {
    const { closeTab, dialog } = setup();
    const tabId = open({ kind: "file", path: "src/a.ts" });

    await expect(closeTab(WORKSPACE_KEY, "missing")).resolves.toBe(false);

    expect(openTabIds()).toContain(tabId);
    expect(dialog.prompts).toEqual([]);
  });
});

describe("closing a tab with unsaved work", () => {
  it("closes it once the user discards the changes", async () => {
    const { closeTab, dialog } = setup();
    const tabId = open({ kind: "file", path: "src/a.ts" });
    setModified(tabId);
    dialog.answer(true);

    await expect(closeTab(WORKSPACE_KEY, tabId)).resolves.toBe(true);

    expect(openTabIds()).not.toContain(tabId);
    expect(dialog.prompts).toHaveLength(1);
  });

  it("keeps it and resumes the pending save when the user cancels", async () => {
    const { closeTab, dialog } = setup();
    const tabId = open({ kind: "file", path: "src/a.ts" });
    const saves: string[] = [];
    setModified(tabId, () => {
      saves.push("suspended");
      return () => saves.push("resumed");
    });
    dialog.answer(false);

    await expect(closeTab(WORKSPACE_KEY, tabId)).resolves.toBe(false);

    expect(openTabIds()).toContain(tabId);
    expect(saves).toEqual(["suspended", "resumed"]);
  });
});

describe("closing a New Agent tab", () => {
  const draftId = "new-agent-draft";
  const draftKey = buildDraftStoreKey({ serverId: SERVER_ID, agentId: "", draftId });

  it("closes an empty draft without a prompt", async () => {
    const { closeTab, dialog } = setup();
    const tabId = open({ kind: "draft", draftId });

    await expect(closeTab(WORKSPACE_KEY, tabId)).resolves.toBe(true);

    expect(openTabIds()).not.toContain(tabId);
    expect(dialog.prompts).toEqual([]);
  });

  it("keeps the conversation if it starts while the discard prompt is open", async () => {
    const { closeTab, dialog } = setup();
    const tabId = open({ kind: "draft", draftId });
    useDraftStore.getState().editDraftText({ draftKey, text: "My first prompt" });
    const answer = Promise.withResolvers<boolean>();
    dialog.answer(answer.promise);

    const close = closeTab(WORKSPACE_KEY, tabId);
    expect(dialog.prompts).toHaveLength(1);
    useWorkspaceLayoutStore.getState().replaceTab(WORKSPACE_KEY, tabId, {
      kind: "agent",
      agentId: "started-agent",
    });
    answer.resolve(true);

    await expect(close).resolves.toBe(false);
    expect(openTabIds()).toContain(tabId);
  });

  it("keeps the tab and unsent text when the user cancels", async () => {
    const { closeTab, dialog } = setup();
    const tabId = open({ kind: "draft", draftId });
    useDraftStore.getState().stageDraftText({ draftKey, text: "Keep my prompt" });
    expect(useDraftStore.getState().getDraftInput(draftKey)).toBeUndefined();
    dialog.answer(false);

    await expect(closeTab(WORKSPACE_KEY, tabId)).resolves.toBe(false);

    expect(dialog.prompts).toHaveLength(1);
    expect(openTabIds()).toContain(tabId);
    expect(useDraftStore.getState().getDraftInput(draftKey)?.text).toBe("Keep my prompt");
  });

  it("abandons an attachment-only draft when the user confirms", async () => {
    const { closeTab, dialog } = setup();
    const tabId = open({ kind: "draft", draftId });
    useDraftStore.getState().saveDraftInput({
      draftKey,
      draft: {
        text: "",
        attachments: [
          { kind: "workspace_file", path: "README.md", selection: { kind: "whole_file" } },
        ],
      },
    });
    dialog.answer(true);

    await expect(closeTab(WORKSPACE_KEY, tabId)).resolves.toBe(true);

    expect(openTabIds()).not.toContain(tabId);
    expect(dialog.prompts).toHaveLength(1);
    expect(useDraftStore.getState().drafts[draftKey]).toMatchObject({
      lifecycle: "abandoned",
      input: { text: "", attachments: [] },
    });
  });
});

describe("closing a terminal tab", () => {
  function openTerminal(queryClient: QueryClient): string {
    queryClient.setQueryData(TERMINALS_KEY, {
      terminals: [{ id: "t1" }, { id: "t2" }],
    });
    return open({ kind: "terminal", terminalId: "t1" });
  }

  it("kills the terminal and drops it from the cached list once confirmed", async () => {
    const { closeTab, dialog, daemon, queryClient } = setup();
    const tabId = openTerminal(queryClient);
    dialog.answer(true);

    await expect(closeTab(WORKSPACE_KEY, tabId)).resolves.toBe(true);

    expect(openTabIds()).not.toContain(tabId);
    expect(daemon.requests).toEqual([["killTerminal", "t1"]]);
    expect(queryClient.getQueryData(TERMINALS_KEY)).toEqual({ terminals: [{ id: "t2" }] });
  });

  it("keeps the tab and the terminal when cancelled", async () => {
    const { closeTab, dialog, daemon, queryClient } = setup();
    const tabId = openTerminal(queryClient);
    dialog.answer(false);

    await expect(closeTab(WORKSPACE_KEY, tabId)).resolves.toBe(false);

    expect(openTabIds()).toContain(tabId);
    expect(daemon.requests).toEqual([]);
  });

  it("refetches the terminal list when the daemon cannot kill the terminal", async () => {
    const { closeTab, dialog, daemon, queryClient } = setup();
    const tabId = openTerminal(queryClient);
    daemon.killSucceeds = false;
    dialog.answer(true);

    await closeTab(WORKSPACE_KEY, tabId);

    await vi.waitFor(() =>
      expect(queryClient.getQueryState(TERMINALS_KEY)?.isInvalidated).toBe(true),
    );
  });

  it("reports the tab as closing while its prompt is open and asks only once", async () => {
    const { closeTab, closing, dialog, queryClient } = setup();
    const tabId = openTerminal(queryClient);
    let answer: (confirmed: boolean) => void = () => {};
    dialog.answer(new Promise<boolean>((resolve) => (answer = resolve)));

    const first = closeTab(WORKSPACE_KEY, tabId);
    await vi.waitFor(() => expect(dialog.prompts).toHaveLength(1));
    expect(closing.getState()[WORKSPACE_KEY]?.has(tabId)).toBe(true);
    await expect(closeTab(WORKSPACE_KEY, tabId)).resolves.toBe(false);

    answer(false);
    await first;
    expect(closing.getState()[WORKSPACE_KEY]?.has(tabId)).toBe(false);
    expect(dialog.prompts).toHaveLength(1);
  });
});

describe("closing one tab concurrently", () => {
  it("closes a simple tab once when two closes race and still reopens it", async () => {
    const { closeTab, closedTabs, reopenClosedTab } = setup();
    const tabId = open({ kind: "file", path: "src/a.ts" });

    const first = closeTab(WORKSPACE_KEY, tabId);
    const second = closeTab(WORKSPACE_KEY, tabId);

    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(false);
    expect(openTabIds()).not.toContain(tabId);
    expect(closedTabs.getState()[WORKSPACE_KEY]).toHaveLength(1);

    expect(reopenClosedTab(WORKSPACE_KEY)).toBe(true);
    expect(openTabIds()).toContain(tabId);
  });

  it("runs browser cleanup once when two closes race", async () => {
    const { closeTab } = setup();
    const browserId = "browser-race";
    const tabId = open({ kind: "browser", browserId });
    const browserState = useBrowserStore.getState();
    const removeBrowser = vi.spyOn(browserState, "removeBrowser");

    try {
      const first = closeTab(WORKSPACE_KEY, tabId);
      const second = closeTab(WORKSPACE_KEY, tabId);

      await expect(Promise.all([first, second])).resolves.toEqual([true, false]);
      expect(removeBrowser).toHaveBeenCalledTimes(1);
      expect(removeBrowser).toHaveBeenCalledWith(browserId);
      expect(openTabIds()).not.toContain(tabId);
    } finally {
      removeBrowser.mockRestore();
    }
  });

  it("guards a modified tab before the discard prompt so only one prompt opens", async () => {
    const { closeTab, closing, dialog } = setup();
    const tabId = open({ kind: "file", path: "src/a.ts" });
    setModified(tabId);
    const answer = Promise.withResolvers<boolean>();
    dialog.answer(answer.promise);

    const first = closeTab(WORKSPACE_KEY, tabId);
    await vi.waitFor(() => expect(dialog.prompts).toHaveLength(1));
    expect(closing.getState()[WORKSPACE_KEY]?.has(tabId)).toBe(true);

    await expect(closeTab(WORKSPACE_KEY, tabId)).resolves.toBe(false);
    expect(dialog.prompts).toHaveLength(1);

    answer.resolve(true);
    await expect(first).resolves.toBe(true);
    expect(openTabIds()).not.toContain(tabId);
    expect(closing.getState()[WORKSPACE_KEY]?.has(tabId)).toBe(false);
  });

  it("dismisses a sheet once when two closes race", async () => {
    const { closeTab } = setup();
    open({ kind: "file", path: "src/stays.ts" });
    useWorkspaceLayoutStore.getState().setLayoutMode("compact");
    seedAgent("parent");
    seedAgent("a-sheet", { parentAgentId: "parent" });
    const tabId = open({ kind: "agent", agentId: "a-sheet" });
    const sheetTabIds = () =>
      useWorkspaceLayoutStore
        .getState()
        .sheetsByWorkspace[WORKSPACE_KEY]?.map((sheet) => sheet.tab.tabId) ?? [];
    expect(sheetTabIds()).toEqual([tabId]);

    const first = closeTab(WORKSPACE_KEY, tabId);
    const second = closeTab(WORKSPACE_KEY, tabId);

    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(false);
    expect(sheetTabIds()).toEqual([]);
  });

  it("hides an agent once when two closes race", async () => {
    const { closeTab, daemon, closedTabs } = setup();
    seedAgent("a-race");
    const tabId = open({ kind: "agent", agentId: "a-race" });
    expect(
      await Promise.all([closeTab(WORKSPACE_KEY, tabId), closeTab(WORKSPACE_KEY, tabId)]),
    ).toEqual([true, false]);
    expect(daemon.requests).toEqual([]);
    expect(closedTabs.getState()[WORKSPACE_KEY]).toHaveLength(1);
  });
});

describe("closing an agent tab", () => {
  it.each(["idle", "running"] as const)(
    "closes a %s root locally, even offline",
    async (status) => {
      const { closeTab, dialog, daemon, disconnect } = setup();
      seedAgent("a1", { status });
      const tabId = open({ kind: "agent", agentId: "a1" });
      disconnect();
      await expect(closeTab(WORKSPACE_KEY, tabId)).resolves.toBe(true);
      expect(openTabIds()).not.toContain(tabId);
      expect(
        useWorkspaceLayoutStore.getState().hiddenAgentIdsByWorkspace[WORKSPACE_KEY]?.has("a1"),
      ).toBe(true);
      expect(dialog.prompts).toEqual([]);
      expect(daemon.requests).toEqual([]);
    },
  );

  it("only releases a subagent's open-tab label, leaving it running", async () => {
    const { closeTab, dialog, daemon } = setup();
    seedAgent("child", { status: "running", parentAgentId: "parent" });
    const tabId = open({ kind: "agent", agentId: "child" });

    await expect(closeTab(WORKSPACE_KEY, tabId)).resolves.toBe(true);

    expect(openTabIds()).not.toContain(tabId);
    expect(dialog.prompts).toEqual([]);
    expect(daemon.requests).toEqual([["updateAgent", "child", ["false"]]]);
  });

  it("keeps a subagent tab and reports why when the host is unreachable", async () => {
    const { closeTab, disconnect, errors } = setup();
    seedAgent("child", { parentAgentId: "parent" });
    const tabId = open({ kind: "agent", agentId: "child" });
    disconnect();

    await expect(closeTab(WORKSPACE_KEY, tabId)).resolves.toBe(false);

    expect(openTabIds()).toContain(tabId);
    expect(errors).toHaveLength(1);
  });

  it("dismisses an agent's sheet without archiving it", async () => {
    const { closeTab, daemon } = setup();
    seedAgent("parent");
    seedAgent("child", { parentAgentId: "parent" });
    open({ kind: "file", path: "src/a.ts" });
    useWorkspaceLayoutStore.getState().setLayoutMode("compact");
    const tabId = open({ kind: "agent", agentId: "child" });
    const sheetTabIds = () =>
      useWorkspaceLayoutStore
        .getState()
        .sheetsByWorkspace[WORKSPACE_KEY]?.map((sheet) => sheet.tab.tabId) ?? [];
    expect(sheetTabIds()).toEqual([tabId]);

    await expect(closeTab(WORKSPACE_KEY, tabId)).resolves.toBe(true);

    expect(sheetTabIds()).toEqual([]);
    expect(daemon.requests).toEqual([]);
  });
});

describe("closing a pane", () => {
  function openSidePane(): { paneId: string; tabIds: string[] } {
    open({ kind: "file", path: "src/stays.ts" });
    const paneId = useWorkspaceLayoutStore
      .getState()
      .splitPaneEmpty(WORKSPACE_KEY, { targetPaneId: "main", position: "right" });
    if (!paneId) throw new Error("Pane did not split");
    seedAgent("a1");
    return {
      paneId,
      tabIds: [
        open({ kind: "agent", agentId: "a1" }),
        open({ kind: "terminal", terminalId: "t1" }),
      ],
    };
  }

  function paneIds(): string[] {
    const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[WORKSPACE_KEY];
    return collectAllPanes(layout.root).map((pane) => pane.id);
  }

  it("asks once, tears down every tab and removes the pane", async () => {
    const { closePane, dialog, daemon } = setup();
    const { paneId, tabIds } = openSidePane();
    dialog.answer(true);

    await expect(closePane(WORKSPACE_KEY, paneId)).resolves.toBe(true);

    expect(dialog.prompts).toHaveLength(1);
    expect(daemon.requests).toEqual([["closeItems", { agentIds: [], terminalIds: ["t1"] }]]);
    expect(paneIds()).not.toContain(paneId);
    for (const tabId of tabIds) expect(openTabIds()).not.toContain(tabId);
  });

  it("keeps a pane when its child cannot release its open-tab marker", async () => {
    const { closePane, dialog, disconnect, errors } = setup();
    open({ kind: "file", path: "src/stays.ts" });
    const paneId = useWorkspaceLayoutStore
      .getState()
      .splitPaneEmpty(WORKSPACE_KEY, { targetPaneId: "main", position: "right" });
    if (!paneId) throw new Error("Pane did not split");
    seedAgent("child", { parentAgentId: "parent" });
    const tabId = open({ kind: "agent", agentId: "child" });
    disconnect();
    dialog.answer(true);
    await expect(closePane(WORKSPACE_KEY, paneId)).resolves.toBe(false);
    expect(paneIds()).toContain(paneId);
    expect(openTabIds()).toContain(tabId);
    expect(errors).toHaveLength(1);
  });

  it("keeps the pane and its tabs when cancelled", async () => {
    const { closePane, dialog, daemon } = setup();
    const { paneId, tabIds } = openSidePane();
    dialog.answer(false);

    await expect(closePane(WORKSPACE_KEY, paneId)).resolves.toBe(false);

    expect(daemon.requests).toEqual([]);
    expect(paneIds()).toContain(paneId);
    expect(openTabIds()).toEqual(expect.arrayContaining(tabIds));
  });

  it("still closes terminalIds when another client archived all batch agents while confirming", async () => {
    const { closeTabs, dialog, daemon } = setup();
    seedAgent("a-race-1", {});
    const stayTab = open({ kind: "file", path: "src/stays.ts" });
    const agentTab = open({ kind: "agent", agentId: "a-race-1" });
    const terminalTab = open({ kind: "terminal", terminalId: "t-race-1" });

    let resolveDialog!: (confirmed: boolean) => void;
    dialog.answer(
      new Promise<boolean>((resolve) => {
        resolveDialog = resolve;
      }),
    );

    const closePromise = closeTabs(WORKSPACE_KEY, [agentTab, terminalTab], "others");
    await vi.waitFor(() => expect(dialog.prompts).toHaveLength(1));

    // Another client archives a-race-1 before the user confirms the dialog.
    seedAgent("a-race-1", { archivedAt: new Date("2026-11-01T00:00:00.000Z") });
    resolveDialog(true);
    await expect(closePromise).resolves.toBe(true);

    await vi.waitFor(() => {
      expect(daemon.requests).toContainEqual([
        "closeItems",
        { agentIds: [], terminalIds: ["t-race-1"] },
      ]);
    });
    expect(mainTabIds()).toEqual([stayTab]);
  });

  it("reads the current client after confirmation when connections switch during bulk close", async () => {
    const { closeTabs, dialog, daemon, switchDaemon } = setup();
    seedAgent("a-switch-1", {});
    const stayTab = open({ kind: "file", path: "src/stays.ts" });
    const agentTab = open({ kind: "agent", agentId: "a-switch-1" });
    const terminalTab = open({ kind: "terminal", terminalId: "t-switch-1" });

    let resolveDialog!: (confirmed: boolean) => void;
    dialog.answer(
      new Promise<boolean>((resolve) => {
        resolveDialog = resolve;
      }),
    );

    const closePromise = closeTabs(WORKSPACE_KEY, [agentTab, terminalTab], "others");
    await vi.waitFor(() => expect(dialog.prompts).toHaveLength(1));

    const switchedDaemon = switchDaemon();
    resolveDialog(true);
    await expect(closePromise).resolves.toBe(true);

    await vi.waitFor(() => {
      expect(switchedDaemon.requests).toEqual([
        ["closeItems", { agentIds: [], terminalIds: ["t-switch-1"] }],
      ]);
    });
    expect(daemon.requests).toEqual([]);
    expect(mainTabIds()).toEqual([stayTab]);
  });
});

function mainTabIds(): string[] {
  const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[WORKSPACE_KEY];
  return [...(collectAllPanes(layout.root)[0]?.tabIds ?? [])];
}

describe("closed-tab recovery", () => {
  it("records closed agent and utility tabs, skips terminals/drafts/new_tab/browser, and isolates stacks per workspace", async () => {
    const OTHER_WORKSPACE_KEY = `${SERVER_ID}:workspace-2`;
    const { closeTab, closedTabs, reopenClosedTab, dialog } = setup();
    dialog.answer(true);
    seedAgent("a-rec");

    const fileTab = open({ kind: "file", path: "src/index.ts" });
    const diffTab = open({ kind: "working_diff" });
    const changesTab = open({ kind: "changes_tree" });
    const prTab = open({ kind: "pull_request" });
    const pluginTab = open({
      kind: "plugin",
      pluginId: "plug-a",
      panelId: "panel-a",
      context: "workspace",
    });
    const agentTab = open({ kind: "agent", agentId: "a-rec" });
    const terminalTab = open({ kind: "terminal", terminalId: "t-skip" });
    const draftTab = open({ kind: "draft", draftId: "d-skip" });
    const browserTab = open({ kind: "browser", browserId: "b-skip" });
    const newTab = useWorkspaceLayoutStore
      .getState()
      .openTab({ workspaceKey: WORKSPACE_KEY, target: { kind: "new_tab" }, intent: "new" })!;

    for (const id of [
      fileTab,
      diffTab,
      changesTab,
      prTab,
      pluginTab,
      agentTab,
      terminalTab,
      draftTab,
      browserTab,
      newTab,
    ]) {
      await expect(closeTab(WORKSPACE_KEY, id)).resolves.toBe(true);
    }

    expect(closedTabs.getState()[WORKSPACE_KEY]?.map((entry) => entry.target.kind)).toEqual([
      "agent",
      "plugin",
      "pull_request",
      "changes_tree",
      "working_diff",
      "file",
    ]);
    expect(closedTabs.getState()[OTHER_WORKSPACE_KEY]).toBeUndefined();
    expect(reopenClosedTab(OTHER_WORKSPACE_KEY)).toBe(false);

    // Reopen in LIFO order: agent first, then plugin, PR, changes, working_diff, file.
    expect(reopenClosedTab(WORKSPACE_KEY)).toBe(true);
    expect(reopenClosedTab(WORKSPACE_KEY)).toBe(true);
    expect(reopenClosedTab(WORKSPACE_KEY)).toBe(true);
    expect(reopenClosedTab(WORKSPACE_KEY)).toBe(true);
    expect(reopenClosedTab(WORKSPACE_KEY)).toBe(true);
    expect(reopenClosedTab(WORKSPACE_KEY)).toBe(true);
    expect(closedTabs.getState()[WORKSPACE_KEY]).toBeUndefined();
  });

  it("caps closed-tab stack at 10 entries per workspace", async () => {
    const { closeTab, closedTabs } = setup();
    const tabIds = Array.from({ length: 12 }, (_, index) =>
      open({ kind: "file", path: `src/file-${index}.ts` }),
    );
    for (const tabId of tabIds) {
      await expect(closeTab(WORKSPACE_KEY, tabId)).resolves.toBe(true);
    }
    const stack = closedTabs.getState()[WORKSPACE_KEY] ?? [];
    expect(stack).toHaveLength(10);
    expect(stack[0]?.target).toEqual({ kind: "file", path: "src/file-11.ts" });
    expect(stack[9]?.target).toEqual({ kind: "file", path: "src/file-2.ts" });
  });

  it("reopening a closed agent tab leaves the daemon alone and focuses it at its original position", async () => {
    const { closeTab, reopenClosedTab, daemon } = setup();
    seedAgent("a-first");
    seedAgent("a-mid");
    seedAgent("a-last");
    const firstTab = open({ kind: "agent", agentId: "a-first" });
    const midTab = open({ kind: "agent", agentId: "a-mid" });
    const lastTab = open({ kind: "agent", agentId: "a-last" });

    await expect(closeTab(WORKSPACE_KEY, midTab)).resolves.toBe(true);
    expect(mainTabIds()).toEqual([firstTab, lastTab]);

    expect(reopenClosedTab(WORKSPACE_KEY)).toBe(true);
    expect(daemon.requests).toEqual([]);
    expect(
      useWorkspaceLayoutStore.getState().hiddenAgentIdsByWorkspace[WORKSPACE_KEY]?.has("a-mid"),
    ).toBeFalsy();
    expect(mainTabIds()).toEqual([firstTab, midTab, lastTab]);
    const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[WORKSPACE_KEY];
    const pane = collectAllPanes(layout.root)[0];
    expect(pane?.focusedTabId).toBe(midTab);
  });

  it("preserves saved tab state when closing and reopening utility tabs", async () => {
    const { closeTab, reopenClosedTab } = setup();
    open({ kind: "file", path: "src/stay.ts" });
    const diffTab = open({ kind: "working_diff" });
    const savedState = { treeVisible: true, treeWidth: 280, collapsed: ["packages/app"] };
    useWorkspaceLayoutStore.getState().setTabState(WORKSPACE_KEY, diffTab, savedState);

    await expect(closeTab(WORKSPACE_KEY, diffTab)).resolves.toBe(true);
    expect(reopenClosedTab(WORKSPACE_KEY)).toBe(true);

    const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[WORKSPACE_KEY];
    const reopened = collectAllTabs(layout.root).find(
      (candidate) => candidate.target.kind === "working_diff",
    );
    expect(reopened?.state).toEqual(savedState);
  });

  it("caps utility-only bulk closes to the 10-entry stack", async () => {
    const { closeTabs, dialog, closedTabs } = setup();
    open({ kind: "file", path: "src/stay.ts" });
    const utilityTabs = Array.from({ length: 12 }, (_, index) =>
      open({ kind: "file", path: `src/util-${index}.ts` }),
    );
    dialog.answer(true);

    await expect(closeTabs(WORKSPACE_KEY, utilityTabs, "others")).resolves.toBe(true);
    const stack = closedTabs.getState()[WORKSPACE_KEY] ?? [];
    expect(stack).toHaveLength(10);
  });
});
