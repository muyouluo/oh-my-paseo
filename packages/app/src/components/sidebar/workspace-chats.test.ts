import { describe, expect, it } from "vitest";
import type { WorkspaceTab } from "@/workspace-tabs/model";
import { sidebarAutoOpenIds, workspaceChats, workspaceRowStatus } from "./workspace-chats";

describe("workspace status", () => {
  it("shows a conversation status exactly once", () => {
    const busy = new Set(["running", "needs_input"] as const);
    expect(workspaceRowStatus("needs_input", busy, true, "done", false)).toBe("done");
    expect(workspaceRowStatus("running", busy, false, "done", false)).toBe("needs_input");
  });
  it("keeps independent terminals and scripts visible while expanded", () => {
    const visible = new Set(["failed", "running"] as const);
    expect(workspaceRowStatus("failed", visible, true, "running", false)).toBe("running");
    expect(workspaceRowStatus("failed", visible, true, "done", true)).toBe("running");
    expect(workspaceRowStatus("failed", visible, false, "running", true)).toBe("failed");
    expect(workspaceRowStatus("done", new Set(), true, "done", false)).toBe("done");
  });
});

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
    ).toEqual([{ tabId: draft.tabId, target: draft.target }]);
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
  it("shows even one conversation and omits supporting panes", () => {
    expect(
      workspaceChats([
        tabs[0],
        { ...makeTab(1), target: { kind: "files" } },
        { ...makeTab(2), target: { kind: "new_tab" } },
      ]),
    ).toEqual([{ tabId: tabs[0].tabId, target: tabs[0].target }]);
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
    expect(workspaceChats([tabs[2], tabs[0]], directory, new Set(["id-1", "id-2"]))).toEqual([
      { tabId: tabs[0].tabId, target: tabs[0].target },
    ]);
  });
});
