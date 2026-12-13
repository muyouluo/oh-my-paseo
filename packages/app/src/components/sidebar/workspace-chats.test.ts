import { describe, expect, it } from "vitest";
import type { WorkspaceTab } from "@/workspace-tabs/model";
import { workspaceChats } from "./workspace-chats";

const makeTab = (n: number): WorkspaceTab => ({
  tabId: "tab-" + n,
  target: { kind: "agent", agentId: "id-" + n },
  createdAt: n,
});
const tabs = Array.from({ length: 7 }, (_, i) => makeTab(i));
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
