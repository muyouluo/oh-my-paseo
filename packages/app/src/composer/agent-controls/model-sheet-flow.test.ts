import { describe, expect, it } from "vitest";
import {
  AGENT_SHEET_HOME,
  initialAgentSheetPage,
  resolveAgentSheetEscape,
} from "./model-sheet-flow";

describe("opening agent settings", () => {
  it("opens the model list when a draft needs its first provider", () => {
    expect(initialAgentSheetPage(" ", 0)).toEqual({ kind: "model" });
  });
  it("opens saved presets for a fresh draft and the catalog when a model is selected", () => {
    expect(initialAgentSheetPage("", 1)).toBe(AGENT_SHEET_HOME);
    expect(initialAgentSheetPage("codex", 0)).toEqual({ kind: "model" });
    expect(initialAgentSheetPage("codex", 2)).toEqual({ kind: "model" });
  });

  it("dismisses the direct picker after clearing its search", () => {
    const page = { kind: "model" } as const;
    expect(resolveAgentSheetEscape({ page, query: "gpt", directlyOpened: true })).toBe(
      "clearQuery",
    );
    expect(resolveAgentSheetEscape({ page, query: "", directlyOpened: true })).toBe("close");
  });
});

describe("agent settings sheet Escape", () => {
  it("clears a search before it leaves the page", () => {
    expect(resolveAgentSheetEscape({ page: { kind: "model" }, query: "opus" })).toBe("clearQuery");
  });

  it("returns from a page to home", () => {
    expect(resolveAgentSheetEscape({ page: { kind: "model" }, query: "" })).toBe("home");
    expect(
      resolveAgentSheetEscape({ page: { kind: "select", controlId: "feature-branch" }, query: "" }),
    ).toBe("home");
  });

  it("closes the sheet from home", () => {
    expect(resolveAgentSheetEscape({ page: AGENT_SHEET_HOME, query: "" })).toBe("close");
  });
});
