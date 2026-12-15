import { describe, it, expect } from "vitest";
import {
  allocateSymbols,
  assignedKey,
  chooseSymbol,
  collections,
  iconKey,
  optionsFor,
  storedSymbol,
  symbols,
  themes,
} from "./catalog";
describe("workbench identity", () => {
  it("covers all atlas cells and only uses available workspace glyphs", () => {
    expect(new Set(symbols).size).toBe(140);
    for (const theme of themes) {
      expect(optionsFor(theme)).toHaveLength(theme === "mixed" ? 140 : 20);
      for (const key of optionsFor(theme)) expect(storedSymbol({ [iconKey]: key }, true)).toBe(key);
    }
  });
  it("fills unused slots first and still assigns a valid icon after exhaustion", () => {
    const entries = Array.from({ length: 21 }, (_, i) => ({ id: "agent-" + i }));
    const result = allocateSymbols(entries, "forest");
    expect(new Set(Array.from(result.values()).slice(0, 20)).size).toBe(20);
    expect(collections.forest).toContain(result.get("agent-20"));
    expect(allocateSymbols(entries, "forest")).toEqual(result);
  });
  it("keeps a chosen icon after an automatic assignment arrives, a rename or theme change", () => {
    const a = { id: "a", metadata: { [iconKey]: "owl", [assignedKey]: "fox" } };
    const b = { id: "b", metadata: { [assignedKey]: "gem-stone" } };
    const next = allocateSymbols([a, b, { id: "c" }], "quest");
    expect(next.get("a")).toBe("owl");
    expect(next.get("b")).toBe("gem-stone");
    expect(next.get("c")).not.toBe("gem-stone");
    expect(storedSymbol({ [iconKey]: "folder" })).toBeNull();
    expect(storedSymbol({ [iconKey]: "folder" }, true)).toBe("scroll");
  });
  it("reads old workspace icons without replacing manual edits or repeating them in new workspaces", () => {
    const entries = [
      { id: "old", metadata: { [assignedKey]: "orbit" } },
      { id: "chosen", metadata: { [iconKey]: "rocket", [assignedKey]: "moon" } },
      ...Array.from({ length: 18 }, (_, i) => ({ id: "ws-" + i })),
    ];
    const result = allocateSymbols(entries, "cosmos", true);
    expect(result.get("old")).toBe("ringed-planet");
    expect(result.get("chosen")).toBe("rocket");
    expect(new Set(result.values())).toEqual(new Set(collections.cosmos));
    expect(storedSymbol({ [iconKey]: "orbit" })).toBeNull();
    expect(storedSymbol({ [iconKey]: "missing", [assignedKey]: "fox" }, true)).toBe("fox");
    expect(entries[0]).toEqual({ id: "old", metadata: { [assignedKey]: "orbit" } });
  });
  it("rerolls away from the previous choice, even in a full collection", () => {
    expect(chooseSymbol(["fox", "owl"], new Set(["fox", "owl"]), "seed", "fox")).toBe("owl");
  });
});
