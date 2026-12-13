/**
 * The pages of the compact agent settings sheet. One sheet swaps its page in place; nothing stacks
 * a second sheet over it.
 */
export type AgentSheetPage =
  | { kind: "home" }
  | { kind: "model" }
  /** A select too long to scan on home, by control id; `mode` is the agent's mode. */
  | { kind: "select"; controlId: string };

export const AGENT_SHEET_HOME: AgentSheetPage = { kind: "home" };
const MODEL_PAGE: AgentSheetPage = { kind: "model" };

// The model name is a direct target. Only a blank draft with saved profiles opens
// those presets first. Settings remain reachable from the model page header.
export function initialAgentSheetPage(provider: string, profileCount: number) {
  return !provider.trim() && profileCount > 0 ? AGENT_SHEET_HOME : MODEL_PAGE;
}

export type AgentSheetEscape = "clearQuery" | "home" | "close";

/** Escape undoes one step: the search, then the page, then the sheet. */
export function resolveAgentSheetEscape(input: {
  page: AgentSheetPage;
  query: string;
  directlyOpened?: boolean;
}): AgentSheetEscape {
  if (input.page.kind === "home") return "close";
  if (input.query.trim().length > 0) return "clearQuery";
  return input.directlyOpened ? "close" : "home";
}
