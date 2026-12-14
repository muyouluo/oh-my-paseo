import type { Agent } from "@/stores/session-store";

export type CloseAgentTabPolicy = { kind: "local" } | { kind: "release-label" };

export function resolveCloseAgentTabPolicy(
  agent: Pick<Agent, "parentAgentId"> | null | undefined,
): CloseAgentTabPolicy {
  if (agent?.parentAgentId) {
    return { kind: "release-label" };
  }

  return { kind: "local" };
}
