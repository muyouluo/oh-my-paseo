import type { Agent, WorkspaceDescriptor } from "@/stores/session-store";
import { isWorkspaceRootAgent } from "@/subagents/policies";
import { getWorkspaceStateBucketPriority } from "@getpaseo/protocol/agent-state-bucket";
import { deriveSidebarStateBucket, STATUS_BUCKET_ORDER } from "./sidebar-agent-state";

export interface ReviewConversation {
  agentId: string;
  title: string | null;
  status: "needs_input" | "failed" | "attention";
  at: Date;
}
export interface ConversationSummary {
  counts: Record<WorkspaceDescriptor["status"], number>;
  review: ReviewConversation[];
}
function sameSummary(a: ConversationSummary | undefined, b: ConversationSummary) {
  if (!a || a.review.length !== b.review.length) return false;
  for (const key of STATUS_BUCKET_ORDER) {
    if (a.counts[key] !== b.counts[key]) return false;
  }
  if (!a.review.length) return true;
  return a.review.every((item, i) => {
    const next = b.review[i];
    return (
      item.agentId === next.agentId &&
      item.title === next.title &&
      item.status === next.status &&
      item.at.getTime() === next.at.getTime()
    );
  });
}

export interface WorkspaceAgentActivity {
  summary?: ConversationSummary;
  agentId: string;
  status: WorkspaceDescriptor["status"];
  enteredAt: Date | null;
}

function workspaceAgentStatus(agent: Agent): Agent["status"] {
  if (agent.turn.phase !== "idle") return "running";
  return agent.status === "running" ? "idle" : agent.status;
}

export function buildWorkspaceAgentActivityIndex(
  agents: ReadonlyMap<string, Agent>,
  previous?: ReadonlyMap<string, WorkspaceAgentActivity>,
): Map<string, WorkspaceAgentActivity> {
  const activityByWorkspaceId = new Map<string, WorkspaceAgentActivity>();

  for (const agent of agents.values()) {
    const parentAgent = agent.parentAgentId ? agents.get(agent.parentAgentId) : undefined;
    if (
      agent.archivedAt ||
      agent.background ||
      !agent.workspaceId ||
      !isWorkspaceRootAgent(agent, parentAgent)
    ) {
      continue;
    }

    const enteredAt = agent.attentionTimestamp ?? agent.updatedAt;
    const status = deriveSidebarStateBucket({
      status: workspaceAgentStatus(agent),
      backgroundWork: agent.backgroundWork,
      waitingOn: agent.waitingOn,
      pendingPermissionCount: agent.pendingPermissions.length,
      requiresAttention: agent.requiresAttention,
      attentionReason: agent.attentionReason,
    });
    const current = activityByWorkspaceId.get(agent.workspaceId);
    // Only mutate summaries built by this pass. Reuse immutable results once all agents contributed.
    const summary: ConversationSummary = current?.summary ?? {
      counts: { needs_input: 0, failed: 0, attention: 0, running: 0, waiting: 0, done: 0 },
      review: [],
    };
    summary.counts[status]++;
    if (status === "needs_input" || status === "failed" || status === "attention") {
      summary.review.push({ agentId: agent.id, title: agent.title, status, at: enteredAt });
    }
    if (!outranks(status, enteredAt, current)) continue;
    activityByWorkspaceId.set(agent.workspaceId, {
      summary,
      agentId: agent.id,
      status,
      enteredAt,
    });
  }

  if (previous) reuseUnchangedActivity(activityByWorkspaceId, previous, agents);

  if (previous && areWorkspaceAgentActivityIndexesIdentical(previous, activityByWorkspaceId)) {
    return previous instanceof Map ? previous : new Map(previous);
  }
  return activityByWorkspaceId;
}

function outranks(
  status: WorkspaceAgentActivity["status"],
  enteredAt: Date,
  current: WorkspaceAgentActivity | undefined,
): boolean {
  if (!current) return true;
  const priorityDifference =
    getWorkspaceStateBucketPriority(status) - getWorkspaceStateBucketPriority(current.status);
  return (
    priorityDifference < 0 ||
    (priorityDifference === 0 && (!current.enteredAt || enteredAt > current.enteredAt))
  );
}

function areWorkspaceAgentActivityIndexesIdentical(
  previous: ReadonlyMap<string, WorkspaceAgentActivity>,
  next: ReadonlyMap<string, WorkspaceAgentActivity>,
): boolean {
  if (previous.size !== next.size) {
    return false;
  }
  for (const [workspaceId, activity] of next) {
    if (previous.get(workspaceId) !== activity) {
      return false;
    }
  }
  return true;
}

function reuseUnchangedActivity(
  activityByWorkspaceId: Map<string, WorkspaceAgentActivity>,
  previous: ReadonlyMap<string, WorkspaceAgentActivity>,
  agents: ReadonlyMap<string, Agent>,
) {
  for (const [workspaceId, activity] of activityByWorkspaceId) {
    const previousActivity = previous.get(workspaceId);
    if (!previousActivity) continue;
    if (activity.summary && sameSummary(previousActivity.summary, activity.summary)) {
      activity.summary = previousActivity.summary;
    }
    if (previousActivity.status !== activity.status) continue;
    if (previousActivity.agentId === activity.agentId) {
      if (previousActivity.summary === activity.summary) {
        activityByWorkspaceId.set(workspaceId, previousActivity);
      } else if (!agents.get(activity.agentId)?.attentionTimestamp) {
        activity.enteredAt = previousActivity.enteredAt;
      }
      continue;
    }
    // A working agent bumps `updatedAt` on every usage update, so with two of them in one
    // workspace the latest one alternates. Only an attention event is a new entry time; an
    // `updatedAt` bump keeps the time the workspace entered this status.
    if (!agents.get(activity.agentId)?.attentionTimestamp) {
      activityByWorkspaceId.set(workspaceId, {
        ...activity,
        enteredAt: previousActivity.enteredAt,
      });
    }
  }
}
