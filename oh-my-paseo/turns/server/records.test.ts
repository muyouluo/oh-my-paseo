import { expect, test } from "vitest";
import { createRecords } from "./records";

test("separates concurrent agents, deduplicates a request and finalizes only its turn", () => {
  const records = createRecords();
  records.start({ agentId: "one", title: "Alpha", provider: "codex", turnId: "a", now: 100 });
  records.start({ agentId: "two", title: "Beta", provider: "codex", turnId: "b", now: 150 });
  records.ask("one", "r1");
  records.ask("one", "r1");
  records.ask("two", "r2");
  records.resolve("one", "r1");
  records.finish("one", "a", "completed", 3100);
  expect(records.view().map((r) => [r.title, r.state, r.requests, r.pending, r.elapsedMs])).toEqual(
    [
      ["Beta", "running", 1, 1, null],
      ["Alpha", "completed", 1, 0, 3000],
    ],
  );
  records.start({ agentId: "one", title: "New", provider: "codex", turnId: "next", now: 3600 });
  records.finish("one", "a", "failed", 4000);
  expect(records.view()[0].state).toBe("running");
  records.archive("one");
  expect(records.view().map((r) => r.title)).toEqual(["Beta"]);
});

test("retains the last 50 closed turns, handles an absent turn id and clears pending prompts", () => {
  const records = createRecords();
  for (let i = 0; i < 55; i++) {
    records.start({
      agentId: "same",
      title: String(i),
      provider: "codex",
      turnId: null,
      now: i * 10,
    });
    records.ask("same", "id");
    records.finish("same", null, "canceled", i * 10 + 5);
  }
  expect(records.view()).toHaveLength(50);
  expect(records.view()[0]).toMatchObject({
    title: "54",
    state: "canceled",
    requests: 1,
    pending: 0,
  });
});
