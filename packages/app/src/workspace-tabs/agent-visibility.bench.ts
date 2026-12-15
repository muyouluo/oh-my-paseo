import { bench, describe } from "vitest";
import type { Agent } from "@/stores/session-store";
import { buildWorkspaceAgentActivityIndex } from "@/utils/workspace-agent-activity";
import { createWorkspaceAgentVisibilitySelector } from "./agent-visibility";

// Measure one directory update shared by all retained views. Excludes network and rendering.
function scenario(viewCount: number) {
  const agents = new Map<string, Agent>();
  const agentDetails = new Map<string, Agent>();
  for (let i = 0; i < 200; i++) {
    const id = String(i);
    agents.set(id, {
      id,
      workspaceId: "w" + (i % 50),
      createdAt: new Date(((i * 173) % 199) * 1000),
      updatedAt: new Date(0),
      status: i < 10 ? "running" : "idle",
      turn: { phase: i < 10 ? "open" : "idle" },
      pendingPermissions: [],
    } as unknown as Agent);
  }
  const readers = Array.from({ length: viewCount }, (_, i) =>
    createWorkspaceAgentVisibilitySelector({ workspaceId: "w" + i, serverId: "local" }),
  );
  let index = buildWorkspaceAgentActivityIndex(agents);
  let tick = 0;
  return () => {
    const id = String(tick++ % 10);
    agents.set(id, { ...agents.get(id)!, updatedAt: new Date(tick) });
    const snapshot = new Map(agents);
    index = buildWorkspaceAgentActivityIndex(snapshot, index);
    const state = { sessions: { local: { agents: snapshot, agentDetails } } };
    for (const read of readers) {
      const visibility = read(state);
      if (
        visibility.autoOpenAgentIds.size !== 4 ||
        visibility.foreignAgentIds.size !== 196 ||
        index.size !== 50
      )
        throw new Error("Invalid workspace visibility");
    }
  };
}

describe("50 workspaces, 200 conversations, 10 streaming", () => {
  for (const n of [1, 10, 50])
    bench(n === 1 ? "1 retained view" : n + " retained views", scenario(n));
});
