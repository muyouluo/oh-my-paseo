import type { Agent } from "@/stores/session-store";
import { isWorkspaceRootAgent } from "./workspace-root-policy";

export type CloseAgentTabPolicy = { kind: "local" } | { kind: "release-label" };

export function resolveCloseAgentTabPolicy(
  agent:
    | (Parameters<typeof isWorkspaceRootAgent>[0] & Partial<Pick<Agent, "archivedAt">>)
    | null
    | undefined,
  parentAgent?: Pick<Agent, "workspaceId" | "archivedAt">,
): CloseAgentTabPolicy {
  if (!agent) {
    return { kind: "local" };
  }
  if (agent.archivedAt != null || isWorkspaceRootAgent(agent, parentAgent)) {
    return { kind: "local" };
  }
  if (parentAgent?.archivedAt != null) {
    return { kind: "local" };
  }
  return { kind: "release-label" };
}
