import equal from "fast-deep-equal";
import { useSessionStore, type Agent } from "@/stores/session-store";
import type { PendingPermission } from "@/types/shared";
import { derivePendingPermissionKey } from "@/utils/agent-snapshots";
import { buildDraftStoreKey } from "@/stores/draft-keys";
import { useDraftStore } from "@/stores/draft-store";
import { getInitDeferred, getInitKey, rejectInitDeferred } from "@/utils/agent-initialization";
import { reduceTurnLiveness } from "@/timeline/turn-liveness";

export type PendingPermissionEntry = PendingPermission;

interface ProjectedAgent {
  active?: Agent;
  detail?: Agent;
}

function withoutAgents(ids: ReadonlySet<string>) {
  return <T>(current: Map<string, T>): Map<string, T> => {
    let next: Map<string, T> | undefined;
    for (const id of ids) {
      if (!current.has(id)) continue;
      next ??= new Map(current);
      next.delete(id);
    }
    return next ?? current;
  };
}

function patchAgentSlot(batch: ReadonlyMap<string, ProjectedAgent>, slot: keyof ProjectedAgent) {
  return (current: Map<string, Agent>): Map<string, Agent> => {
    let next: Map<string, Agent> | undefined;
    for (const [id, projection] of batch) {
      const value = projection[slot];
      if (value === current.get(id)) continue;
      next ??= new Map(current);
      if (value) next.set(id, value);
      else next.delete(id);
    }
    return next ?? current;
  };
}

/**
 * Every update arrives as a whole new agent, so each nested value (capabilities, modes, labels) is
 * a new object even when it did not change. Keep the stored value for every field that is equal,
 * and the stored agent when nothing changed, so a reader of one field sees a new value only when
 * that field changes.
 */
export function keepUnchangedFields(stored: Agent, incoming: Agent): Agent {
  const next = { ...incoming };
  let changed = Object.keys(stored).length !== Object.keys(next).length;
  for (const key of Object.keys(next) as (keyof Agent)[]) {
    if (next[key] === stored[key]) continue;
    if (key in stored && equal(next[key], stored[key])) {
      Object.assign(next, { [key]: stored[key] });
    } else {
      changed = true;
    }
  }
  return changed ? next : stored;
}

export function mergeSnapshotTurn(previous: Agent | undefined, incoming: Agent): Agent {
  if (!previous) return incoming;
  const activeTurn =
    incoming.turn.phase === "open"
      ? { turnId: incoming.turn.turnId, startedAt: incoming.turn.startedAt }
      : null;
  const turn = reduceTurnLiveness(previous.turn, {
    type: "snapshot",
    activeTurn,
    ...(incoming.turn.phase === "pending_next" ? { nextTurnPending: true } : {}),
  });
  return turn === incoming.turn ? incoming : { ...incoming, turn };
}

export class AgentStoreProjection {
  constructor(private readonly serverId: string) {}

  private publishActivity(agent: Agent): void {
    useSessionStore.getState().setAgentLastActivity(agent.id, agent.lastActivityAt);
  }

  /** Projects a single agent's effective active/detail slots into `useSessionStore`. */
  projectSingle(agentId: string, projected: ProjectedAgent): void {
    const store = useSessionStore.getState();
    store.setAgents(this.serverId, (current) => {
      const previous = current.get(agentId);
      if (projected.active) {
        if (previous === projected.active) return current;
        const next = new Map(current);
        next.set(agentId, projected.active);
        return next;
      }
      if (!previous) return current;
      const next = new Map(current);
      next.delete(agentId);
      return next;
    });

    store.setAgentDetails(this.serverId, (current) => {
      const previous = current.get(agentId);
      if (projected.detail) {
        if (previous === projected.detail) return current;
        const next = new Map(current);
        next.set(agentId, projected.detail);
        return next;
      }
      if (!previous) return current;
      const next = new Map(current);
      next.delete(agentId);
      return next;
    });

    if (projected.active) {
      this.replacePendingPermissions(projected.active);
      this.publishActivity(projected.active);
      return;
    }

    if (projected.detail) {
      this.replacePendingPermissions(projected.detail);
    }
  }

  /** Patch only the removed IDs. An outstanding unarchive may still own an active slot. */
  projectRemovals(batch: ReadonlyMap<string, ProjectedAgent>): void {
    const store = useSessionStore.getState();
    store.setAgents(this.serverId, patchAgentSlot(batch, "active"));
    store.setAgentDetails(this.serverId, patchAgentSlot(batch, "detail"));
    const removed = new Set<string>();
    for (const [id, projected] of batch) {
      if (projected.active) this.publishActivity(projected.active);
      if (!projected.active && !projected.detail) removed.add(id);
    }
    this.clearDirectorySideEffects(removed, batch);
  }

  /** Replaces the entire projected directory state in `useSessionStore`. */
  replaceProjected(input: {
    agents: Map<string, Agent>;
    details: Map<string, Agent>;
    pendingPermissions: Map<string, PendingPermissionEntry>;
    markHydrated: boolean;
  }): void {
    const store = useSessionStore.getState();
    store.setAgents(this.serverId, input.agents);
    store.setAgentDetails(this.serverId, input.details);
    store.setAgentLastActivityBatch(
      new Map(Array.from(input.agents.values(), (agent) => [agent.id, agent.lastActivityAt])),
    );
    store.setPendingPermissions(this.serverId, input.pendingPermissions);
    if (input.markHydrated) {
      store.setHasHydratedAgents(this.serverId, true);
    }
  }

  /** Most agent updates carry the same permissions; those leave the store untouched. */
  private replacePendingPermissions(agent: Agent): void {
    useSessionStore.getState().setPendingPermissions(this.serverId, (current) => {
      if (holdsExactly(current, agent)) return current;
      const pending = new Map(current);
      for (const [key, entry] of pending) if (entry.agentId === agent.id) pending.delete(key);
      for (const request of agent.pendingPermissions) {
        const key = derivePendingPermissionKey(agent.id, request);
        pending.set(key, { key, agentId: agent.id, request });
      }
      return pending;
    });
  }

  clearDirectorySideEffects(
    removed: ReadonlySet<string>,
    batch?: ReadonlyMap<string, ProjectedAgent>,
  ): void {
    if (!removed.size && !batch?.size) return;
    const store = useSessionStore.getState();
    store.setPendingPermissions(this.serverId, (current) => {
      let next: Map<string, PendingPermissionEntry> | undefined;
      for (const [key, pending] of current) {
        if (!removed.has(pending.agentId) && !batch?.has(pending.agentId)) continue;
        next ??= new Map(current);
        next.delete(key);
      }
      if (batch) {
        for (const [agentId, projected] of batch) {
          const retained = projected.active ?? projected.detail;
          if (!retained) continue;
          for (const request of retained.pendingPermissions) {
            const key = derivePendingPermissionKey(agentId, request);
            next ??= new Map(current);
            next.set(key, { key, agentId, request });
          }
        }
      }
      return next ?? current;
    });
    if (!removed.size) return;
    const removeKeys = withoutAgents(removed);
    store.setInitializingAgents(this.serverId, removeKeys);
    // A queued activity update from immediately before the removal must not revive a timestamp.
    store.flushAgentLastActivity();
    store.setAgentLastActivityBatch(removeKeys);
    for (const agentId of removed) {
      const initKey = getInitKey(this.serverId, agentId);
      if (getInitDeferred(initKey)) {
        rejectInitDeferred(initKey, new Error("Agent was removed during initialization"));
      }
    }
  }

  removeFromDirectory(agentId: string): void {
    const store = useSessionStore.getState();
    const removeKey = withoutAgents(new Set([agentId]));
    store.setAgents(this.serverId, removeKey);
    // Leaving the active directory (for example an archived agent loaded for history) must not
    // wipe an archived detail snapshot that an open pane is currently displaying.
    store.setAgentDetails(this.serverId, (current) => {
      const existing = current.get(agentId);
      if (!existing || existing.archivedAt != null) return current;
      const next = new Map(current);
      next.delete(agentId);
      return next;
    });
    this.clearDirectorySideEffects(new Set([agentId]));
  }

  remove(agentId: string): void {
    this.removeFromDirectory(agentId);
    useSessionStore.getState().setAgentDetails(this.serverId, withoutAgents(new Set([agentId])));
    useDraftStore.getState().clearDraftInput({
      draftKey: buildDraftStoreKey({ serverId: this.serverId, agentId }),
      lifecycle: "abandoned",
    });
    // Leaving the active list does not release the transcript: an archived chat open in
    // History stays readable. The viewed timeline owner releases it once nobody shows it.
    useSessionStore.getState().releaseAgentTimeline(this.serverId, agentId);
  }
}

/** Whether the store's pending permissions for the agent are exactly the ones it carries. */
function holdsExactly(pending: ReadonlyMap<string, PendingPermission>, agent: Agent): boolean {
  let held = 0;
  for (const entry of pending.values()) if (entry.agentId === agent.id) held += 1;
  if (held !== agent.pendingPermissions.length) return false;
  return agent.pendingPermissions.every((request) =>
    equal(pending.get(derivePendingPermissionKey(agent.id, request))?.request, request),
  );
}
