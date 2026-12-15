import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { afterEach, describe, expect, it } from "vitest";
import type { SidebarWorkspaceEntry } from "@/hooks/use-sidebar-workspaces-list";
import { i18n } from "@/i18n/i18next";
import { CompactViewportContext } from "@/shell-layout/viewport-context";
import {
  SidebarWorkspaceRowFrame,
  SidebarWorkspaceRowContent,
} from "./sidebar-workspace-row-content";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const noop = () => {};
const container = document.createElement("div");
document.body.appendChild(container);
const root = createRoot(container);

afterEach(() => {
  act(() => {
    root.render(null);
  });
});

function makeWorkspace(): SidebarWorkspaceEntry {
  return {
    workspaceKey: "srv-1:ws-1",
    serverId: "srv-1",
    workspaceId: "ws-1",
    projectViewKey: "prj-1",
    projectName: "Project 1",
    projectRootPath: "/repo/prj-1",
    workspaceDirectory: "/repo/prj-1/ws-1",
    workspaceDirectoryLabel: "ws-1",
    projectKind: "git",
    workspaceKind: "worktree",
    name: "ws-1",
    title: null,
    currentBranch: null,
    statusBucket: "done",
    statusEnteredAt: null,
    waitingOn: 0,
    heartbeatCount: 0,
    createdAt: null,
    lastUserMessageAt: null,
    archivingAt: null,
    diffStat: null,
    prHint: null,
    archiveHasUncommittedChanges: null,
    archiveUnpushedCommitCount: null,
    scripts: [],
    hasRunningScripts: false,
  };
}

const style = { width: 258 };
function withCounts(workspace: SidebarWorkspaceEntry, running: number) {
  return {
    ...workspace,
    name: "A long workspace title for small screens",
    conversations: {
      counts: { needs_input: 1, running, waiting: 0, done: 2, failed: 0, attention: 0 },
      review: [],
    },
  };
}

it("keeps single conversations quiet and fits multiple status counts on a compact row", async () => {
  const workspace = makeWorkspace();
  const client = new QueryClient();
  const render = async (running: number) => {
    const entry = withCounts(workspace, running);
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <I18nextProvider i18n={i18n}>
            <SafeAreaProvider>
              <CompactViewportContext.Provider value={true}>
                <View style={style}>
                  <SidebarWorkspaceRowContent
                    workspace={entry}
                    isHovered={false}
                    isLoading={false}
                    backdrop="surfaceSidebar"
                  />
                </View>
              </CompactViewportContext.Provider>
            </SafeAreaProvider>
          </I18nextProvider>
        </QueryClientProvider>,
      ),
    );
  };
  const counts = () => container.querySelector('[data-testid="conversation-counts"]');
  await render(0);
  expect(counts()).toBeNull();
  await render(3);
  expect(counts()?.textContent).toBe("13");
  expect(counts()?.getAttribute("aria-label")).toContain("3");
  const title = container.querySelector('[data-testid^="sidebar-workspace-title"]')!;
  expect(title.getBoundingClientRect().width).toBeGreaterThan(50);
  expect(counts()!.getBoundingClientRect().right - title.getBoundingClientRect().left).toBeLessThan(
    258,
  );
});

describe("SidebarWorkspaceRowFrame", () => {
  it("ignores touch pointerenter/pointerleave events and bypasses WorkspaceHoverCard when compact", async () => {
    const workspace = makeWorkspace();
    const states: boolean[] = [];

    await act(async () => {
      root.render(
        <I18nextProvider i18n={i18n}>
          <SafeAreaProvider>
            <CompactViewportContext.Provider value={true}>
              <View testID="frame-host">
                <SidebarWorkspaceRowFrame workspace={workspace} selected={false} onPress={noop}>
                  {({ isHovered }) => {
                    states.push(isHovered);
                    return (
                      <View testID="row-hover-target" data-hovered={isHovered ? "true" : "false"} />
                    );
                  }}
                </SidebarWorkspaceRowFrame>
              </View>
            </CompactViewportContext.Provider>
          </SafeAreaProvider>
        </I18nextProvider>,
      );
    });

    const host = document.querySelector<HTMLElement>('[data-testid="frame-host"]');
    const target = document.querySelector<HTMLElement>('[data-testid="row-hover-target"]');
    expect(host).not.toBeNull();
    expect(target).not.toBeNull();
    // The row and its add button share the conversation group without a hover-card wrapper.
    const add = host?.querySelector('[data-testid^="sidebar-new-chat-"]');
    expect(add).toBeTruthy();
    expect(target?.parentElement).toBe(add?.parentElement?.parentElement);
    expect(target?.parentElement?.parentElement).toBe(host);

    await act(async () => {
      target?.dispatchEvent(
        new PointerEvent("pointerover", { bubbles: true, pointerType: "touch" }),
      );
    });
    expect(states[states.length - 1]).toBe(false);

    await act(async () => {
      target?.dispatchEvent(
        new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }),
      );
    });
    expect(states[states.length - 1]).toBe(true);

    // Touch leave must not clear an active mouse hover.
    await act(async () => {
      target?.dispatchEvent(
        new PointerEvent("pointerout", { bubbles: true, pointerType: "touch" }),
      );
    });
    expect(states[states.length - 1]).toBe(true);

    await act(async () => {
      target?.dispatchEvent(
        new PointerEvent("pointerout", { bubbles: true, pointerType: "mouse" }),
      );
    });
    expect(states[states.length - 1]).toBe(false);
  });
});
