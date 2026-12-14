import { describe, expect, it } from "vitest";
import type { WorkspaceTab } from "@/workspace-tabs/model";
import { sidebarAutoOpenIds, workspaceChats } from "./workspace-chats";

const makeTab = (n: number): WorkspaceTab => ({
  tabId: "tab-" + n,
  target: { kind: "agent", agentId: "id-" + n },
  createdAt: n,
});
const tabs = Array.from({ length: 7 }, (_, i) => makeTab(i));
describe("sidebar draft handoff", () => {
  const draft: WorkspaceTab = { ...makeTab(1), target: { kind: "draft", draftId: "new" } };
  const open = [tabs[0], draft];
  const directory = ["id-0", "id-1"];
  const pending = {
    serverId: "local",
    draftId: "new",
    lifecycle: "active",
    agentId: null,
  } as const;

  it("keeps the same two rows while the agent directory races the create response", () => {
    const before = workspaceChats(open);
    const early = sidebarAutoOpenIds(open, directory, "local", { new: pending });
    expect(workspaceChats(open, early)).toEqual(before);
    expect(
      workspaceChats([draft], sidebarAutoOpenIds([draft], ["id-1"], "local", { new: pending })),
    ).toEqual([]);
    const sent = { ...pending, agentId: "id-1", lifecycle: "sent" } as const;
    expect(
      workspaceChats(
        open,
        sidebarAutoOpenIds(open, [...directory, "remote"], "local", { new: sent }),
      ).map((chat) => chat.tabId),
    ).toEqual(["tab-0", "tab-1", "agent_remote"]);
    const promoted = [tabs[0], tabs[1]];
    const after = workspaceChats(
      promoted,
      sidebarAutoOpenIds(promoted, directory, "local", { new: sent }),
    );
    expect(after.map((chat) => chat.tabId)).toEqual(before.map((chat) => chat.tabId));
    expect(after[1]?.target).toEqual({ kind: "agent", agentId: "id-1" });
  });

  it("does not reserve a row for an unsent, failed, closed or other host's draft", () => {
    expect(sidebarAutoOpenIds(open, directory, "local", {})).toEqual(directory);
    expect(
      sidebarAutoOpenIds(open, directory, "local", { new: { ...pending, lifecycle: "abandoned" } }),
    ).toEqual(directory);
    expect(sidebarAutoOpenIds([tabs[0]], directory, "local", { new: pending })).toEqual(directory);
    expect(sidebarAutoOpenIds(open, directory, "other", { new: pending })).toEqual(directory);
  });
});

describe("workspace chat shortcuts", () => {
  it("does not repeat a single conversation or include supporting panes", () => {
    expect(
      workspaceChats([
        tabs[0],
        { ...makeTab(1), target: { kind: "files" } },
        { ...makeTab(2), target: { kind: "new_tab" } },
      ]),
    ).toEqual([]);
  });
  it("carries the existing target so cross-workspace navigation can reveal the exact draft", () => {
    expect(
      workspaceChats([tabs[0], { ...makeTab(1), target: { kind: "draft", draftId: "draft" } }]),
    ).toEqual([
      { tabId: "tab-0", target: { kind: "agent", agentId: "id-0" } },
      { tabId: "tab-1", target: { kind: "draft", draftId: "draft" } },
    ]);
  });
  it("shows all open conversations in their tab order even beyond four", () => {
    expect(workspaceChats(tabs).map((c) => c.tabId)).toEqual(tabs.map((t) => t.tabId));
  });
  it("shows unvisited conversations and keeps existing layout order without resurrecting closed tabs", () => {
    const directory = ["id-0", "id-1", "id-2"];
    expect(workspaceChats([], directory).map((chat) => chat.tabId)).toEqual([
      "agent_id-0",
      "agent_id-1",
      "agent_id-2",
    ]);
    expect(
      workspaceChats([tabs[2], tabs[0]], directory, new Set(["id-1"])).map((chat) => chat.tabId),
    ).toEqual(["tab-2", "tab-0"]);
    expect(workspaceChats([tabs[2], tabs[0]], directory, new Set(["id-1", "id-2"]))).toEqual([]);
  });
});
