import { MAX_EXPLICIT_AGENT_TITLE_CHARS } from "@getpaseo/protocol/agent-title-limits";
import type { FirstAgentContext } from "@getpaseo/protocol/messages";

const MAX_INITIAL_AGENT_TITLE_CHARS = Math.min(60, MAX_EXPLICIT_AGENT_TITLE_CHARS);

function deriveInitialAgentTitle(prompt: string): string | null {
  const firstContentLine = prompt
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstContentLine) {
    return null;
  }
  const normalized = firstContentLine.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return null;
  }
  // Titles are visible outside the conversation. Reject likely secrets before truncating.
  if (
    /^(?:<chat-history-summary>|\[(?:user|assistant|system)\]|\x60{3}|(?:(?:git|npm|pnpm|curl|ssh|powershell|python)\s|(?:export|set)\s+\w+\s*=)|\$\s)/iu.test(
      normalized,
    ) ||
    /(?:\b(?:authorization|password|passwd|token|secret|api[_-]?key|access[_-]?key)\b|密码|密钥|令牌)\s*[:=：]|\bbearer\s+|-----BEGIN .*PRIVATE KEY|\b(?:sk-|gh[pousr]_|github_pat_)[\w-]{8,}|[A-Za-z0-9+/=_-]{36,}/iu.test(
      normalized,
    )
  ) {
    return null;
  }
  const clamped = [...normalized].slice(0, MAX_INITIAL_AGENT_TITLE_CHARS).join("").trim();
  return clamped.length > 0 ? clamped : null;
}

export function resolveCreateAgentTitles(options: {
  configTitle?: string | null;
  initialPrompt?: string | null;
}): { explicitTitle: string | null; provisionalTitle: string | null } {
  const explicitTitle =
    typeof options.configTitle === "string" && options.configTitle.trim().length > 0
      ? options.configTitle.trim()
      : null;
  const trimmedPrompt = options.initialPrompt?.trim();
  const provisionalTitle =
    explicitTitle ?? (trimmedPrompt ? deriveInitialAgentTitle(trimmedPrompt) : null);

  return {
    explicitTitle,
    provisionalTitle,
  };
}

export function resolveFirstAgentPromptTitle(firstAgentContext?: FirstAgentContext): string | null {
  return (
    resolveCreateAgentTitles({
      initialPrompt: firstAgentContext?.prompt,
    }).provisionalTitle ?? null
  );
}
