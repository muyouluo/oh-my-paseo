import { describe, expect, it } from "vitest";
import { readPreview, handoffText, type Clip, matches } from "./model";

const timestamp = "2026-12-23T02:15:00Z";
const clip: Clip = {
  key: "internal-key",
  serverId: "private-host-id",
  workspaceId: "internal-id",
  title: "登录回归",
  host: "Studio",
  workspace: "app",
  provider: "codex",
  text: "Test A failed",
  timestamp,
};

describe("relay desk", () => {
  it("never presents an old answer as the result of a newer prompt", () => {
    expect(
      readPreview([
        { timestamp, item: { type: "assistant_message", text: "success" } },
        { timestamp, item: { type: "user_message", text: "recheck" } },
        { timestamp, item: { type: "error", message: "no access" } },
      ]),
    ).toEqual({ prompt: "recheck", reply: null, error: "no access" });
  });
  it("uses the last public message, preserving line breaks and code, excluding private reasoning", () => {
    expect(
      readPreview([
        { timestamp, item: { type: "assistant_message", text: "progress" } },
        { timestamp, item: { type: "reasoning", text: "private" } },
        { timestamp, item: { type: "assistant_message", text: "ok\n  done" } },
      ]).reply,
    ).toEqual({ text: "ok\n  done", timestamp });
  });
  it("quotes only the chosen snapshots in selection order without carrying IDs", () => {
    expect(
      handoffText("Compare", [
        clip,
        { ...clip, host: "Laptop", provider: "claude", text: "line one\n# two" },
      ]),
    ).toBe(
      "Compare\n\n[1] Studio · app · 登录回归 · codex · 2026-12-23T02:15:00Z\n> Test A failed\n\n[2] Laptop · app · 登录回归 · claude · 2026-12-23T02:15:00Z\n> line one\n> # two",
    );
  });
  it("searches hosts, projects and conversations together in any order", () => {
    expect(matches("登录 Ｓtudio", ["Studio", "登录回归"])).toBe(true);
    expect(matches("登录 bot", ["Studio", "登录回归"])).toBe(false);
  });
});
