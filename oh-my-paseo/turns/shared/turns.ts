import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const turn = z.object({
  sequence: z.number(),
  agentId: z.string(),
  title: z.string(),
  provider: z.string(),
  state: z.enum(["running", "completed", "failed", "canceled", "interrupted"]),
  startedAt: z.number(),
  elapsedMs: z.number().nullable(),
  requests: z.number(),
  pending: z.number(),
});
export type Turn = z.infer<typeof turn>;
export const listTurns = defineRpc({
  name: "turns",
  input: z.object({}),
  output: z.array(turn),
});
