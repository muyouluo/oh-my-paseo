import type { AgentAttachment } from "@getpaseo/protocol/messages";
import type {
  AgentPromptInput,
  AgentProvider,
  AgentTimelineItem,
  ProviderSwitchContextSummary,
} from "../agent-sdk-types.js";
import type { ProjectedTimelineRow } from "../timeline-projection.js";
import {
  curateProjectedActivityEntries,
  MAX_FORK_CONTEXT_CHARS,
  type ActivityEntry,
} from "../activity-curator.js";

export const HANDOFF_TAIL_LIMIT = 80;
export const MAX_HANDOFF_CONTEXT_CHARS = MAX_FORK_CONTEXT_CHARS;
const MAX_HANDOFF_METADATA_CHARS = 1_000;
const HANDOFF_OMITTED_MARKER = "[Earlier chat history omitted]\n";
const HANDOFF_CONTEXT_KINDS: readonly AgentTimelineItem["type"][] = [
  "user_message",
  "assistant_message",
  "tool_call",
  "provider_switch",
];

type TextAgentAttachment = Extract<AgentAttachment, { type: "text" }>;

export interface ProviderSwitchHandoffResult {
  attachment: TextAgentAttachment | null;
  summary: ProviderSwitchContextSummary;
}

function trimMetadata(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, MAX_HANDOFF_METADATA_CHARS) : null;
}

function wrapHandoffContextText(input: {
  body: string;
  fromProvider: AgentProvider;
  toProvider: AgentProvider;
  agentTitle?: string | null;
  cwd?: string | null;
}): string {
  const header = [
    `Chat history from this Paseo conversation before switching from ${input.fromProvider} to ${input.toProvider}.`,
  ];
  const agentTitle = trimMetadata(input.agentTitle);
  const cwd = trimMetadata(input.cwd);
  if (agentTitle) header.push(`Conversation: ${agentTitle}`);
  if (cwd) header.push(`Directory: ${cwd}`);
  return `<chat-history-summary>\n${header.join("\n")}\n\n${input.body}\n</chat-history-summary>`;
}

function curateHandoffEntries(rows: readonly ProjectedTimelineRow[]): ActivityEntry[] {
  return curateProjectedActivityEntries(
    rows.map((row) => row.item),
    {
      maxItems: 0,
      labelAssistantMessages: true,
      includeKinds: HANDOFF_CONTEXT_KINDS,
      includeExternalToolInput: false,
    },
  );
}

function truncateMessage(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const marker = "\n[Message truncated]\n";
  if (limit <= marker.length + 2) return text.slice(0, limit);
  const available = limit - marker.length;
  const head = Math.ceil(available / 2);
  return text.slice(0, head) + marker + text.slice(-(available - head));
}

function fitHandoffEntries(
  entries: readonly ActivityEntry[],
  budget: number,
  alreadyHasOlder: boolean,
  omissionMarker = HANDOFF_OMITTED_MARKER,
): { body: string; includedItems: number; charBudgetTruncated: boolean } {
  const prefix = alreadyHasOlder ? omissionMarker : "";
  const fullJoined = entries.map((entry) => entry.text).join("\n");
  if (prefix.length + fullJoined.length <= budget) {
    return {
      body: prefix + fullJoined,
      includedItems: entries.length,
      charBudgetTruncated: false,
    };
  }

  const selected: string[] = [];
  let remaining = Math.max(0, budget - omissionMarker.length);
  for (let index = entries.length - 1; index >= 0; index--) {
    const text = entries[index]!.text;
    const size = text.length + (selected.length > 0 ? 1 : 0);
    if (size > remaining) {
      if (selected.length === 0 && remaining > 0) {
        selected.push(truncateMessage(text, remaining));
      }
      break;
    }
    selected.push(text);
    remaining -= size;
  }

  return {
    body: omissionMarker + selected.toReversed().join("\n"),
    includedItems: selected.length,
    charBudgetTruncated: true,
  };
}

// A whole turn can contain more than 80 rows. If the normal tail dropped the
// request, spend one row on it and keep the newest activity in the remaining space.
function fitHandoffHistory(
  rows: readonly ProjectedTimelineRow[],
  entries: readonly ActivityEntry[],
  budget: number,
  hasOlder: boolean,
) {
  const fitted = fitHandoffEntries(entries, budget, hasOlder);
  const start = rows.length - HANDOFF_TAIL_LIMIT;
  if (start <= 0 && !fitted.charBudgetTruncated) return fitted;

  const index = rows.findLastIndex(
    ({ item }) => item.type === "user_message" && item.text.trim().length > 0,
  );
  if (index < 0) return fitted;
  const recent = curateHandoffEntries(rows.slice(Math.max(index + 1, start + 1)));
  if (index >= start && fitted.includedItems > recent.length) return fitted;

  const [request] = curateHandoffEntries([rows[index]!]);
  if (!request) return fitted;
  const last = recent.at(-1);
  if (!last) return fitHandoffEntries([request], budget, true);

  const gap = "[Some chat history omitted]\n";
  const available = budget - gap.length - 1;
  if (available < 2) return fitted;
  const reserve = Math.min(last.text.length, Math.ceil(available / 2));
  const prompt = truncateMessage(request.text, available - reserve);
  const tail = fitHandoffEntries(recent, budget - prompt.length - 1, true, gap);
  return {
    body: prompt + "\n" + tail.body,
    includedItems: 1 + tail.includedItems,
    charBudgetTruncated: tail.charBudgetTruncated || prompt.length < request.text.length,
  };
}

export function buildProviderSwitchHandoff(input: {
  rows: readonly ProjectedTimelineRow[];
  hasOlder: boolean;
  fromProvider: AgentProvider;
  toProvider: AgentProvider;
  agentTitle?: string | null;
  cwd?: string | null;
  budgetChars?: number;
}): ProviderSwitchHandoffResult {
  const budgetChars = input.budgetChars ?? MAX_HANDOFF_CONTEXT_CHARS;
  const tailWindowExceeded = input.rows.length > HANDOFF_TAIL_LIMIT;
  const boundedRows = tailWindowExceeded ? input.rows.slice(-HANDOFF_TAIL_LIMIT) : input.rows;
  const hasOlder = input.hasOlder || tailWindowExceeded;
  const entries = curateHandoffEntries(boundedRows);

  if (entries.length === 0 && !hasOlder) {
    return {
      attachment: null,
      summary: {
        includedItems: 0,
        truncated: false,
        charCount: 0,
        budgetChars,
      },
    };
  }

  const wrapperOverhead = wrapHandoffContextText({
    body: "",
    fromProvider: input.fromProvider,
    toProvider: input.toProvider,
    agentTitle: input.agentTitle,
    cwd: input.cwd,
  }).length;
  const bodyBudget = Math.max(0, budgetChars - wrapperOverhead);

  const fitted =
    entries.length > 0 || tailWindowExceeded
      ? fitHandoffHistory(input.rows, entries, bodyBudget, hasOlder)
      : { body: HANDOFF_OMITTED_MARKER.trimEnd(), includedItems: 0, charBudgetTruncated: false };

  const omittedReasons: string[] = [];
  if (hasOlder) omittedReasons.push("tail_window_limit");
  if (fitted.charBudgetTruncated) omittedReasons.push("char_budget");

  const text = wrapHandoffContextText({
    body: fitted.body,
    fromProvider: input.fromProvider,
    toProvider: input.toProvider,
    agentTitle: input.agentTitle,
    cwd: input.cwd,
  });

  return {
    attachment: {
      type: "text",
      mimeType: "text/plain",
      contextKind: "chat_history",
      title: "Chat history",
      text,
    },
    summary: {
      includedItems: fitted.includedItems,
      truncated: omittedReasons.length > 0,
      charCount: text.length,
      budgetChars,
      ...(omittedReasons.length > 0 ? { omittedReasons } : {}),
    },
  };
}

export function promptHasChatHistoryAttachment(prompt: AgentPromptInput): boolean {
  if (!Array.isArray(prompt)) return false;
  return prompt.some(
    (block) =>
      block.type === "text" && "contextKind" in block && block.contextKind === "chat_history",
  );
}

export function prependHandoffAttachment(
  prompt: AgentPromptInput,
  attachment: TextAgentAttachment | null,
): AgentPromptInput {
  if (!attachment) return prompt;
  if (typeof prompt === "string") {
    return [attachment, { type: "text", text: prompt }];
  }
  if (!Array.isArray(prompt)) {
    return prompt;
  }
  return [attachment, ...prompt];
}

export function renderProviderPromptText(prompt: AgentPromptInput): string {
  if (typeof prompt === "string") return prompt;
  if (!Array.isArray(prompt)) return "";
  return prompt
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("\n\n")
    .trim();
}
