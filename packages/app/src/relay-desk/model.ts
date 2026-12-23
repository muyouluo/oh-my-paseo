import type { AgentTimelineItem } from "@getpaseo/protocol/agent-types";
import type { Agent, SessionState, WorkspaceDescriptor } from "@/stores/session-store";
import { isWorkspaceRootAgent } from "@/subagents/policies";
import {
  deriveSidebarStateBucket,
  STATUS_BUCKET_ORDER,
  type SidebarStateBucket,
} from "@/utils/sidebar-agent-state";

export type Intent = "review" | "synthesize" | "continue";

interface Address {
  key: string;
  host: string;
  serverId: string;
  workspaceId: string;
}

export interface Destination extends Address {
  name: string;
  project: string;
  directory: string;
}

export interface Clip extends Address {
  title: string;
  workspace: string;
  provider: string;
  text: string;
  timestamp: string;
}

export interface Conversation extends Destination {
  agent: Agent;
  status: SidebarStateBucket;
  title: string;
  at: Date;
  online: boolean;
}

interface Directory {
  serverId: string;
  label: string;
  online: boolean;
  agents: SessionState["agents"];
  workspaces: SessionState["workspaces"];
}

function destinationForWorkspace(
  serverId: string,
  label: string,
  workspace: WorkspaceDescriptor,
): Destination {
  return {
    key: JSON.stringify([serverId, workspace.id]),
    serverId,
    host: label,
    workspaceId: workspace.id,
    name: workspace.title || workspace.name,
    project: workspace.projectCustomName || workspace.projectDisplayName || workspace.name,
    directory: workspace.workspaceDirectory,
  };
}

export function buildDesk(directories: Directory[]) {
  const conversations: Conversation[] = [];
  const destinations: Destination[] = [];
  for (const { serverId, label, online, agents, workspaces } of directories) {
    const targets = new Map<string, Destination>();
    for (const workspace of workspaces.values()) {
      if (workspace.background || workspace.archivingAt) continue;
      const target = destinationForWorkspace(serverId, label, workspace);
      targets.set(workspace.id, target);
      if (online) destinations.push(target);
    }
    for (const agent of agents.values()) {
      const target = agent.workspaceId && targets.get(agent.workspaceId);
      if (
        !target ||
        agent.archivedAt ||
        agent.background ||
        !isWorkspaceRootAgent(
          agent,
          agent.parentAgentId ? agents.get(agent.parentAgentId) : undefined,
        )
      )
        continue;
      const idleStatus = agent.status === "running" ? "idle" : agent.status;
      const status = deriveSidebarStateBucket({
        status: agent.turn.phase !== "idle" ? "running" : idleStatus,
        backgroundWork: agent.backgroundWork,
        attentionReason: agent.attentionReason,
        requiresAttention: agent.requiresAttention,
        waitingOn: agent.waitingOn,
        pendingPermissionCount: agent.pendingPermissions.length,
      });
      conversations.push({
        ...target,
        key: JSON.stringify([serverId, agent.id]),
        agent,
        title: agent.title?.trim() || target.name,
        at: agent.attentionTimestamp ?? agent.lastActivityAt,
        online,
        status,
      });
    }
  }
  conversations.sort(
    (a, b) =>
      Number(b.online) - Number(a.online) ||
      STATUS_BUCKET_ORDER.indexOf(a.status) - STATUS_BUCKET_ORDER.indexOf(b.status) ||
      b.at.getTime() - a.at.getTime(),
  );
  return { conversations, destinations };
}

export function matches(query: string, fields: (string | null | undefined)[]) {
  const text = fields.join(" ").normalize("NFKC").toLowerCase();
  return query
    .trim()
    .normalize("NFKC")
    .toLowerCase()
    .split(/\s+/)
    .every((term) => text.includes(term));
}

export function readPreview(entries: readonly { item: AgentTimelineItem; timestamp: string }[]) {
  let prompt: string | null = null;
  let reply: Pick<Clip, "text" | "timestamp"> | null = null;
  let error: string | null = null;
  for (const { item, timestamp } of entries) {
    if (item.type === "user_message") {
      prompt = item.text;
      reply = null;
      error = null;
    } else if (item.type === "assistant_message" && item.text.trim()) {
      reply = { text: item.text, timestamp };
    } else if (item.type === "error") {
      error = item.message;
    }
  }
  return { prompt, reply, error };
}

export function handoffText(instruction: string, clips: Clip[]) {
  return [
    instruction,
    ...clips.map((clip, i) => {
      const source = [clip.host, clip.workspace, clip.title, clip.provider, clip.timestamp]
        .join(" · ")
        .replace(/[\r\n]+/g, " ");
      return `[${i + 1}] ${source}\n${clip.text.replace(/^/gm, "> ")}`;
    }),
  ].join("\n\n");
}
