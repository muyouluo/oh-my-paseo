import React, { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { PortalProvider } from "@gorhom/portal";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NavigationContext } from "expo-router/react-navigation";
import { I18nextProvider } from "react-i18next";
import { Dimensions } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { clearWorkspaceArchivePending } from "@/contexts/session-workspace-upserts";
import { CoreRegistriesProvider } from "@/core-actions/testing";
import { ToastProvider } from "@/contexts/toast-context";
import { defaultHostAppearance } from "@/hosts/appearance";
import { i18n } from "@/i18n/i18next";
import { KeyboardRoot } from "@/keyboard";
import { registerWorkspaceRouteNavigationRef } from "@/navigation/workspace-route-navigation";
import { getHostRuntimeStore, type HostRuntimeController } from "@/runtime/host-runtime";
import type { UseWorkspaceScriptsMenuPagesInput } from "@/screens/workspace/scripts";
import { WorkspaceHeaderMenuMobile } from "@/screens/workspace/workspace-header-menu";
import { ViewportProvider } from "@/shell-layout/viewport-provider";
import { useSessionStore, type Agent, type WorkspaceDescriptor } from "@/stores/session-store";
import { seedRuntimeWorkspaces, seedSessionWorkspaces } from "@/test/seed-session";
import { TURN_LIVENESS_IDLE, type TurnLiveness } from "@/timeline/turn-liveness";
import type { HostProfile } from "@/types/host-connection";
import { useWorkspaceArchive } from "@/workspace/use-workspace-archive";
import { workspaceRef } from "@/workspace/ref";

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

const SERVER_ID = "srv-archive-hook";
const WORKSPACE_ID = "ws-archive-1";
const TARGET_WORKSPACE_REF = workspaceRef(SERVER_ID, WORKSPACE_ID);
const NOOP = () => {};
const NOOP_FALSE = () => false;
const NOOP_NULL = () => null;
const NOOP_EMPTY_STRING = () => "";
const NOOP_SCRIPTS: UseWorkspaceScriptsMenuPagesInput = {
  actions: {
    start: NOOP,
    stop: NOOP,
    restart: NOOP,
    copyUrl: NOOP,
    resolveLocalLink: NOOP_NULL,
    isStartPending: false,
    isStopPending: false,
    supportsTunnels: false,
    tunnelProviders: [],
    tunnelProvidersStatus: "idle",
    tunnelProvidersError: null,
    loadTunnelProviders: NOOP,
    openTunnel: NOOP,
    closeTunnel: NOOP,
    isOpeningTunnel: NOOP_FALSE,
    isClosingTunnel: NOOP_FALSE,
    getTunnelError: NOOP_NULL,
    getTunnelProviderLabel: NOOP_EMPTY_STRING,
  },
  scripts: [],
  liveTerminalIds: [],
  onViewTerminal: NOOP,
  onOpenUrlInBrowserTab: NOOP,
};
const TEST_NAVIGATION = {
  isFocused: () => true,
  addListener: () => NOOP,
  dispatch: NOOP,
  canGoBack: NOOP_FALSE,
} as never;
const SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
};
const FLEX_FILL_STYLE = { flex: 1 } as const;

function makeHost(): HostProfile {
  const now = "2026-12-10T00:00:00.000Z";
  return {
    serverId: SERVER_ID,
    label: "Local",
    appearance: defaultHostAppearance(),
    lifecycle: {},
    connections: [],
    preferredConnectionId: null,
    createdAt: now,
    updatedAt: now,
  };
}

function makeWorkspace(input: {
  workspaceKind: WorkspaceDescriptor["workspaceKind"];
  diffStat?: WorkspaceDescriptor["diffStat"];
}): WorkspaceDescriptor {
  return {
    createdAt: null,
    lastUserMessageAt: null,
    id: WORKSPACE_ID,
    projectId: "prj-1",
    projectDisplayName: "paseo",
    projectRootPath: "/repo/paseo",
    workspaceDirectory: "/repo/paseo/ws-1",
    projectKind: "git",
    workspaceKind: input.workspaceKind,
    name: "feature-branch",
    status: "done",
    statusEnteredAt: null,
    archivingAt: null,
    diffStat: input.diffStat ?? null,
    scripts: [],
  };
}

function makeAgent(input: { id: string; status?: Agent["status"]; turn?: TurnLiveness }): Agent {
  const now = new Date("2026-12-10T00:00:00.000Z");
  return {
    serverId: SERVER_ID,
    id: input.id,
    provider: "codex",
    status: input.status ?? "idle",
    turn:
      input.turn ??
      (input.status === "running"
        ? { phase: "open", turnId: "turn-1", startedAt: now, cancellationRequestId: null }
        : TURN_LIVENESS_IDLE),
    createdAt: now,
    updatedAt: now,
    lastUserMessageAt: null,
    lastActivityAt: now,
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: false,
      supportsMcpServers: false,
      supportsReasoningStream: false,
      supportsToolInvocations: true,
    },
    currentModeId: null,
    availableModes: [],
    pendingPermissions: [],
    persistence: null,
    title: null,
    cwd: "/repo/paseo/ws-1",
    workspaceId: WORKSPACE_ID,
    model: null,
    parentAgentId: null,
    labels: {},
  };
}

function Providers({ children }: { children: ReactNode }) {
  return (
    <I18nextProvider i18n={i18n}>
      <CoreRegistriesProvider>
        <ToastProvider>{children}</ToastProvider>
      </CoreRegistriesProvider>
    </I18nextProvider>
  );
}

function MenuTestProviders({
  queryClient,
  children,
}: {
  queryClient: QueryClient;
  children: ReactNode;
}) {
  return (
    <NavigationContext.Provider value={TEST_NAVIGATION}>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
          <ViewportProvider>
            <Providers>{children}</Providers>
          </ViewportProvider>
        </SafeAreaProvider>
      </QueryClientProvider>
    </NavigationContext.Provider>
  );
}

function OverlayTestProviders({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={FLEX_FILL_STYLE}>
      <KeyboardRoot>
        <PortalProvider>
          <BottomSheetModalProvider>{children}</BottomSheetModalProvider>
        </PortalProvider>
      </KeyboardRoot>
    </GestureHandlerRootView>
  );
}

const mounted: Array<{ root: Root; container: HTMLDivElement }> = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const entry of mounted.splice(0)) {
    act(() => entry.root.unmount());
    entry.container.remove();
  }
  clearWorkspaceArchivePending({ serverId: SERVER_ID, workspaceId: WORKSPACE_ID });
  act(() => {
    const runtime = getHostRuntimeStore() as unknown as {
      setHostsAndSync: (hosts: HostProfile[]) => void;
    };
    runtime.setHostsAndSync([]);
    useSessionStore.getState().clearSession(SERVER_ID);
  });
});

type ArchivePayload = Awaited<ReturnType<DaemonClient["archiveWorkspace"]>>;

const ARCHIVED: ArchivePayload = {
  requestId: "req-1",
  workspaceId: WORKSPACE_ID,
  archivedAt: "2026-12-10T00:00:00.000Z",
  error: null,
};

const SAFE_IMPACT = { revision: "impact-v1", chats: 1, running: 0, pending: 0, terminals: 0 };

async function mountArchiveHook(input: {
  workspaceKind: WorkspaceDescriptor["workspaceKind"];
  diffStat?: WorkspaceDescriptor["diffStat"];
  isDirty?: boolean;
  aheadOfOrigin?: number;
  agents?: Agent[];
  supportsSafety?: boolean;
  pending?: number;
  terminals?: number;
  /** The host's answers to successive archive requests. Defaults to archived. */
  archiveResponses?: ArchivePayload[];
}) {
  const archiveResponses = [...(input.archiveResponses ?? [])];
  const archiveWorkspace = vi.fn(
    async (_workspaceId: string, _requestId?: string, _options?: { force?: boolean }) =>
      archiveResponses.shift() ?? ARCHIVED,
  );
  const inspectWorkspaceArchive = vi.fn(async (_workspaceId: string) => ({
    requestId: "inspect-1",
    impact: {
      ...SAFE_IMPACT,
      chats: input.agents?.length ?? 0,
      running: input.agents?.filter((agent) => agent.status === "running").length ?? 0,
      pending: input.pending ?? 0,
      terminals: input.terminals ?? 0,
    },
    error: null,
  }));
  const getCheckoutStatus = vi.fn(async () => ({
    cwd: "/repo/paseo/ws-1",
    requestId: "git-1",
    isGit: true,
    isPaseoOwnedWorktree: input.workspaceKind === "worktree",
    repoRoot: "/repo/paseo/ws-1",
    currentBranch: "feature-branch",
    isDirty: input.isDirty ?? false,
    baseRef: "main",
    aheadBehind: { ahead: input.aheadOfOrigin ?? 0, behind: 0 },
    aheadOfOrigin: input.aheadOfOrigin ?? 0,
    behindOfOrigin: 0,
    hasRemote: true,
    remoteUrl: "git@example.com:me/paseo.git",
    error: null,
  }));
  const client = {
    isConnected: true,
    getLastServerInfoMessage: () => null,
    supportsBackgroundWorkspaces: () => false,
    on: () => () => {},
    subscribeRawMessages: () => () => {},
    observeEvents: () => ({ subscribe: () => () => {}, release: async () => {} }),
    archiveWorkspace,
    undoWorkspaceArchive: vi.fn(async () => {}),
    getCheckoutStatus,
    inspectWorkspaceArchive,
  } as unknown as DaemonClient;

  const workspace = makeWorkspace({
    workspaceKind: input.workspaceKind,
    diffStat: input.diffStat,
  });

  const runtime = getHostRuntimeStore() as unknown as {
    setHostsAndSync: (hosts: HostProfile[]) => void;
    controllers: Map<string, HostRuntimeController>;
  };

  act(() => {
    runtime.setHostsAndSync([makeHost()]);
    const controller = runtime.controllers.get(SERVER_ID) as unknown as {
      updateSnapshot: (patch: Record<string, unknown>) => void;
    };
    controller?.updateSnapshot({ connectionStatus: "online", client });
    useSessionStore.getState().initializeSession(SERVER_ID, client, 1);
    useSessionStore.getState().updateSessionServerInfo(SERVER_ID, {
      serverId: SERVER_ID,
      hostname: "localhost",
      version: "0.21.0",
      features: {
        workspaceArchiveUndo: true,
        workspaceArchiveSafety: input.supportsSafety ?? true,
      },
    });
    seedSessionWorkspaces(SERVER_ID, new Map([[workspace.id, workspace]]));
    useSessionStore
      .getState()
      .setAgents(SERVER_ID, new Map((input.agents ?? []).map((agent) => [agent.id, agent])));
  });

  const onArchiveStarted = vi.fn();
  let trigger!: () => void;

  function Harness() {
    const controller = useWorkspaceArchive({
      serverId: SERVER_ID,
      workspaceId: WORKSPACE_ID,
      workspaceKind: input.workspaceKind,
      workspaceDirectory: workspace.workspaceDirectory,
      name: workspace.name,
      diffStat: workspace.diffStat,
      onArchiveStarted,
    });
    trigger = controller.archive;
    return null;
  }

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <Providers>
        <Harness />
      </Providers>,
    );
  });
  mounted.push({ root, container });

  return {
    trigger: () => trigger(),
    archiveWorkspace,
    inspectWorkspaceArchive,
    getCheckoutStatus,
    onArchiveStarted,
    isListed: () =>
      useSessionStore.getState().sessions[SERVER_ID]?.workspaces.has(WORKSPACE_ID) === true,
  };
}

describe("useWorkspaceArchive running-agent confirmations", () => {
  it("archives an idle local-directory workspace without prompting", async () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    const { trigger, archiveWorkspace, onArchiveStarted } = await mountArchiveHook({
      workspaceKind: "local_checkout",
      agents: [makeAgent({ id: "a-idle", status: "idle" })],
    });

    await act(async () => {
      trigger();
    });

    expect(confirmSpy).not.toHaveBeenCalled();
    await expect.poll(() => archiveWorkspace.mock.calls.length).toBe(1);
    expect(onArchiveStarted).toHaveBeenCalledTimes(1);
  });

  it("prompts for a local-directory workspace with a running agent and aborts when canceled", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { trigger, archiveWorkspace, onArchiveStarted } = await mountArchiveHook({
      workspaceKind: "local_checkout",
      agents: [makeAgent({ id: "a-run", status: "running" })],
    });

    await act(async () => {
      trigger();
    });

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(confirmSpy.mock.calls[0]?.[0]).toContain("feature-branch");
    expect(confirmSpy.mock.calls[0]?.[0]).toContain("Running (1)");
    expect(archiveWorkspace).not.toHaveBeenCalled();
    expect(onArchiveStarted).not.toHaveBeenCalled();
  });

  it("archives a local-directory workspace with a running agent when confirmed", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { trigger, archiveWorkspace, onArchiveStarted } = await mountArchiveHook({
      workspaceKind: "local_checkout",
      agents: [makeAgent({ id: "a-run", status: "running" })],
    });

    await act(async () => {
      trigger();
    });

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    await expect.poll(() => archiveWorkspace.mock.calls.length).toBe(1);
    expect(onArchiveStarted).toHaveBeenCalledTimes(1);
  });

  it("prompts for a clean worktree when an agent is running", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { trigger, archiveWorkspace } = await mountArchiveHook({
      workspaceKind: "worktree",
      isDirty: false,
      aheadOfOrigin: 0,
      agents: [makeAgent({ id: "a-run", status: "running" })],
    });

    await act(async () => {
      trigger();
    });

    await expect.poll(() => confirmSpy.mock.calls.length).toBe(1);
    expect(confirmSpy.mock.calls[0]?.[0]).toContain("Running (1)");
    expect(archiveWorkspace).not.toHaveBeenCalled();
  });

  it("confirms interruptions once and preserves a dirty worktree without forcing", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { trigger, archiveWorkspace } = await mountArchiveHook({
      workspaceKind: "worktree",
      isDirty: true,
      aheadOfOrigin: 2,
      diffStat: { additions: 5, deletions: 1 },
      agents: [
        makeAgent({ id: "a-1", status: "running" }),
        makeAgent({ id: "a-2", status: "running" }),
      ],
    });

    await act(async () => {
      trigger();
    });

    await expect.poll(() => archiveWorkspace.mock.calls.length).toBe(1);
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    const message = confirmSpy.mock.calls[0]?.[0] ?? "";
    expect(archiveWorkspace.mock.calls[0]).toEqual([
      WORKSPACE_ID,
      undefined,
      { impactRevision: SAFE_IMPACT.revision },
    ]);
    expect(message).toContain("Running (2)");
    expect(message).toContain("Files and history will be kept");
  });

  it("archives the enclosing workspace from WorkspaceHeaderMenuMobile even when another workspace is active", async () => {
    const archiveWorkspace = vi.fn(async () => ({
      requestId: "req-explicit",
      workspaceId: WORKSPACE_ID,
      archivedAt: "2026-12-10T00:00:00.000Z",
      error: null,
    }));
    const client = {
      isConnected: true,
      getLastServerInfoMessage: () => null,
      supportsBackgroundWorkspaces: () => false,
      on: () => () => {},
      subscribeRawMessages: () => () => {},
      observeEvents: () => ({ subscribe: () => () => {}, release: async () => {} }),
      getDaemonConfig: async () => ({ config: {} }),
      inspectWorkspaceArchive: async () => ({ impact: SAFE_IMPACT }),
      archiveWorkspace,
      undoWorkspaceArchive: vi.fn(async () => {}),
    } as unknown as DaemonClient;

    const target = makeWorkspace({ workspaceKind: "local_checkout" });
    const other: WorkspaceDescriptor = {
      ...target,
      id: "ws-other",
      workspaceDirectory: "/repo/paseo/ws-other",
      name: "other-branch",
    };

    const unregisterNavRef = registerWorkspaceRouteNavigationRef({
      addListener: () => () => {},
      isReady: () => true,
      getCurrentRoute: () => ({
        name: "workspace/[workspaceId]/index",
        params: { serverId: SERVER_ID, workspaceId: other.id },
      }),
    } as never);

    const runtime = getHostRuntimeStore() as unknown as {
      setHostsAndSync: (hosts: HostProfile[]) => void;
      controllers: Map<string, HostRuntimeController>;
    };
    await page.viewport(1280, 800);
    await expect.poll(() => Dimensions.get("window").width).toBe(1280);

    act(() => {
      runtime.setHostsAndSync([makeHost()]);
      const controller = runtime.controllers.get(SERVER_ID) as unknown as {
        updateSnapshot: (patch: Record<string, unknown>) => void;
      };
      controller?.updateSnapshot({ connectionStatus: "online", client });
      useSessionStore.getState().initializeSession(SERVER_ID, client, 1);
      useSessionStore.getState().updateSessionServerInfo(SERVER_ID, {
        serverId: SERVER_ID,
        hostname: "localhost",
        version: "0.21.0",
        features: { workspaceArchiveUndo: true, workspaceArchiveSafety: true },
      });
      seedRuntimeWorkspaces(
        SERVER_ID,
        new Map([
          [target.id, target],
          [other.id, other],
        ]),
      );
      useSessionStore.getState().setAgents(SERVER_ID, new Map());
    });

    const queryClient = new QueryClient();
    const container = document.createElement("div");
    container.style.cssText =
      "width:390px;height:844px;display:flex;flex-direction:column;position:relative;";
    document.body.appendChild(container);
    const root = createRoot(container);
    mounted.push({ root, container });

    try {
      act(() => {
        root.render(
          <MenuTestProviders queryClient={queryClient}>
            <OverlayTestProviders>
              <WorkspaceHeaderMenuMobile
                workspace={TARGET_WORKSPACE_REF}
                scripts={NOOP_SCRIPTS}
                showCreateBrowserTab={false}
                createTerminalDisabled={false}
                canReopenClosedTab={false}
                onReopenClosedTab={NOOP}
                onCreateTerminalWithProfile={NOOP}
                onCreateBrowser={NOOP}
                currentBranchName={null}
                showWorkspaceSetup={false}
                importAgentDisabled={false}
                copyPathDisabled={false}
                onOpenImportSheet={NOOP}
                onCopyWorkspacePath={NOOP}
                onCopyBranchName={NOOP}
                onOpenSetupTab={NOOP}
              />
            </OverlayTestProviders>
          </MenuTestProviders>,
        );
      });

      await page.getByTestId("workspace-header-menu-trigger").click();
      expect(useSessionStore.getState().sessions[SERVER_ID]?.workspaces.get(WORKSPACE_ID)?.id).toBe(
        WORKSPACE_ID,
      );
      await page.getByTestId("workspace-header-archive-workspace").click();

      await expect.poll(() => archiveWorkspace.mock.calls.length).toBe(1);
      expect(archiveWorkspace).toHaveBeenCalledWith(WORKSPACE_ID, undefined, {
        impactRevision: SAFE_IMPACT.revision,
      });
    } finally {
      unregisterNavRef();
      queryClient.clear();
    }
  });
});

describe("workspace archive safety", () => {
  it("requires a host that preserves the checkout, even if it is clean", async () => {
    const hook = await mountArchiveHook({ workspaceKind: "worktree", supportsSafety: false });
    await act(async () => {
      hook.trigger();
    });
    expect(hook.inspectWorkspaceArchive).not.toHaveBeenCalled();
    expect(hook.archiveWorkspace).not.toHaveBeenCalled();
    expect(hook.isListed()).toBe(true);
    await expect
      .poll(() => document.body.textContent)
      .toContain(i18n.t("archiveBin.archiveUpgrade"));
  });

  it("uses the host's impact even without live agents on this client", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const hook = await mountArchiveHook({ workspaceKind: "worktree", terminals: 1, pending: 2 });
    await act(async () => {
      hook.trigger();
    });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0]?.[0]).toContain("waiting (2)");
    expect(confirm.mock.calls[0]?.[0]).toContain("Terminals to close: 1");
    expect(hook.getCheckoutStatus).not.toHaveBeenCalled();
    expect(hook.archiveWorkspace).not.toHaveBeenCalled();
  });

  it("restores the row and requires a fresh inspection after the host reports a revision mismatch", async () => {
    const hook = await mountArchiveHook({
      workspaceKind: "worktree",
      archiveResponses: [{ ...ARCHIVED, archivedAt: null, error: "workspace_archive_changed" }],
    });
    await act(async () => {
      hook.trigger();
    });
    await expect
      .poll(() => document.body.textContent)
      .toContain(i18n.t("archiveBin.archiveChanged"));
    expect(hook.isListed()).toBe(true);
    expect(hook.archiveWorkspace).toHaveBeenCalledTimes(1);
    expect(hook.inspectWorkspaceArchive).toHaveBeenCalledWith(WORKSPACE_ID);
    expect(hook.archiveWorkspace).toHaveBeenCalledWith(WORKSPACE_ID, undefined, {
      impactRevision: SAFE_IMPACT.revision,
    });
  });

  it("says on the toast when the host archived but could not remove the directory", async () => {
    const hook = await mountArchiveHook({
      workspaceKind: "worktree",
      archiveResponses: [
        { ...ARCHIVED, directoryLeftBehind: { path: "/repo/paseo/ws-1", reason: "EBUSY" } },
      ],
    });

    await act(async () => {
      hook.trigger();
    });

    await expect
      .poll(() => document.body.textContent ?? "")
      .toContain("Workspace archived. Its folder is still on disk: /repo/paseo/ws-1");
  });
});
