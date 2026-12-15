import { describe, expect, it } from "vitest";
import { activityLayout, matchActivity, workspaceActivity, type ActivitySource } from "./activity";

describe("reserving room for the new workspace form", () => {
  it("gives up recent rows before hiding the setup fields on smaller windows", () => {
    expect(activityLayout(false, 720, 125).limit).toBe(3);
    expect(activityLayout(false, 720, 437)).toEqual({ limit: 0, collapseHeading: false });
    expect(activityLayout(false, 540, 349)).toEqual({ limit: 0, collapseHeading: true });
  });
  it("keeps the independently scrollable phone list available", () => {
    expect(activityLayout(true, 568, 235)).toEqual({ limit: 8, collapseHeading: false });
  });
  it("uses added height for more rows without expanding indefinitely", () => {
    expect(activityLayout(false, 1368, 125).limit).toBe(7);
    expect(activityLayout(false, 900, 125).limit).toBe(5);
  });
});

function source(key: string, overrides: Partial<ActivitySource> = {}): ActivitySource {
  return {
    workspaceKey: key,
    statusBucket: "done",
    createdAt: new Date(1000),
    lastUserMessageAt: null,
    statusEnteredAt: null,
    archivingAt: null,
    ...overrides,
  };
}

describe("New workspace activity", () => {
  it("searches only the given list by project, directory, branch and title", () => {
    const rows = [
      {
        name: "登录检查",
        projectName: "Atlas",
        currentBranch: "release/one",
        workspaceDirectory: "/apps/mobile",
      },
      { name: "登录修复", projectName: "Web", currentBranch: null, workspaceDirectory: "/web" },
    ];
    expect(matchActivity(rows, "  ")).toBe(rows);
    expect(matchActivity(rows, " ＡtLaS   登录 mobile RELEASE ")).toEqual([rows[0]]);
    expect(matchActivity(rows, "登录")).toEqual(rows);
    expect(matchActivity(rows, "Web one")).toEqual([]);
    expect(matchActivity(rows, "NULL")).toEqual([]);
  });
  it("keeps actionable items separate from active work and omits hidden or closing rows", () => {
    const input = [
      source("done"),
      source("alert", { statusBucket: "attention" }),
      source("prompt", { statusBucket: "needs_input" }),
      source("error", { statusBucket: "failed" }),
      source("live", { statusBucket: "running" }),
      source("child", { statusBucket: "waiting" }),
      source("archiving", { archivingAt: "2026-12-12" }),
      source("hidden", { background: true }),
    ];
    const result = workspaceActivity(input);
    expect(result.recent.map((row) => row.workspaceKey)).toEqual([
      "done",
      "alert",
      "prompt",
      "error",
      "live",
      "child",
    ]);
    expect(result.active.map((row) => row.workspaceKey)).toEqual(["live", "child"]);
    expect(result.review.map((row) => row.workspaceKey)).toEqual(["prompt", "error", "alert"]);
  });
  it("uses the most recent real event for each row without mutating sidebar order", () => {
    const input = [
      source("old", { createdAt: null }),
      source("replied", { statusEnteredAt: new Date(8000), lastUserMessageAt: new Date(2000) }),
      source("new", { createdAt: new Date(3000) }),
      source("asked", { lastUserMessageAt: new Date(9000), statusEnteredAt: new Date(6000) }),
    ];
    expect(workspaceActivity(input).recent.map((item) => item.workspaceKey)).toEqual([
      "asked",
      "replied",
      "new",
      "old",
    ]);
    expect(input[0].workspaceKey).toBe("old");
  });
});

it("lists each request independently without losing concurrent work", () => {
  const at = new Date(100);
  const mixed = source("one", {
    statusBucket: "needs_input",
    conversations: {
      counts: { needs_input: 1, attention: 1, running: 2, failed: 0, waiting: 0, done: 0 },
      review: [
        { agentId: "result", title: "Tests", at, status: "attention" },
        { agentId: "ask", title: "Run", at, status: "needs_input" },
      ],
    },
  });
  const result = workspaceActivity([mixed]);
  expect(result.review.map((row) => row.reviewChat?.agentId)).toEqual(["ask", "result"]);
  expect(result.active).toEqual([mixed]);
  expect(result.recent).toEqual([mixed]);
});
