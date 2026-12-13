import type { PluginServerContext } from "@getpaseo/plugin/server";
import { createRecords } from "./server/records";
import { listTurns } from "./shared/turns";

export default function contribute(server: PluginServerContext) {
  const records = createRecords();
  server.handle(listTurns, () => records.view());
  server.addHook("agent.turn.before", async ({ agent, turnId }) => {
    if (agent.background) return;
    records.start({
      agentId: agent.id,
      title: agent.title?.slice(0, 96) || agent.id.slice(0, 8),
      provider: agent.provider,
      turnId,
      now: Date.now(),
    });
  });
  server.addHook("agent.permission.before", async ({ agent, request }) =>
    records.ask(agent.id, request.id),
  );
  server.addHook("agent.permission.after", async ({ agent, requestId }) =>
    records.resolve(agent.id, requestId),
  );
  server.addHook("agent.turn.after", async ({ agent, turnId, outcome }) =>
    records.finish(agent.id, turnId, outcome.kind, Date.now()),
  );
  server.addHook("agent.close.after", async ({ agent }) => records.close(agent.id, Date.now()));
  server.addHook("agent.archive.after", async ({ agent }) => records.archive(agent.id));
  return () => {};
}
