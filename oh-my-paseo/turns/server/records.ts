import type { Turn } from "../shared/turns";

interface Start {
  agentId: string;
  title: string;
  provider: string;
  turnId: string | null;
  now: number;
}

export function createRecords() {
  // Paseo runs one turn per agent. Identifiers may be reused on the next turn.
  const live = new Map<
    string,
    { row: Turn; turnId: string | null; seen: Set<string>; waiting: Set<string> }
  >();
  let sequence = 0;
  let closed: Turn[] = [];

  function finish(
    agentId: string,
    turnId: string | null,
    state: Exclude<Turn["state"], "running">,
    now: number,
  ) {
    const current = live.get(agentId);
    if (!current || current.turnId !== turnId) return;
    const { row } = current;
    live.delete(agentId);
    closed.unshift({ ...row, state, pending: 0, elapsedMs: Math.max(0, now - row.startedAt) });
    if (closed.length > 50) closed.pop();
  }

  function close(agentId: string, now: number) {
    const current = live.get(agentId);
    if (current) finish(agentId, current.turnId, "interrupted", now);
  }

  return {
    start({ agentId, title, provider, turnId, now }: Start) {
      const prior = live.get(agentId);
      if (prior && turnId !== null && prior.turnId === turnId) return;
      close(agentId, now);
      live.set(agentId, {
        row: {
          sequence: ++sequence,
          agentId,
          title,
          provider,
          startedAt: now,
          state: "running",
          elapsedMs: null,
          requests: 0,
          pending: 0,
        },
        turnId,
        seen: new Set(),
        waiting: new Set(),
      });
    },
    ask(agentId: string, id: string) {
      const active = live.get(agentId);
      if (!active || active.seen.has(id)) return;
      active.seen.add(id);
      active.waiting.add(id);
      active.row.requests = active.seen.size;
      active.row.pending = active.waiting.size;
    },
    resolve(agentId: string, id: string) {
      const active = live.get(agentId);
      if (active?.waiting.delete(id)) active.row.pending = active.waiting.size;
    },
    finish,
    close,
    archive(agentId: string) {
      live.delete(agentId);
      closed = closed.filter((row) => row.agentId !== agentId);
    },
    view() {
      const running = Array.from(live.values(), (item) => ({ ...item.row }));
      return [...running.sort((a, b) => b.startedAt - a.startedAt), ...closed];
    },
  };
}
