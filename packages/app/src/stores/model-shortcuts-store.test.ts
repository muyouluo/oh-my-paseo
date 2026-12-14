import { beforeEach, describe, expect, it } from "vitest";
import { modelScope, useModelShortcuts } from "./model-shortcuts-store";

describe("model picker local preferences", () => {
  beforeEach(() => {
    useModelShortcuts.setState({ shortcuts: {} });
  });

  it("keeps three distinct explicit picks, ignores an empty row, and restores stars on reload", async () => {
    const { record } = useModelShortcuts.getState();
    const scope = modelScope("host", "local");
    for (const id of ["a", "b", "c", "d", "b", ""]) {
      record("host", "local", id, "select");
    }
    record("host", "local", "c", "favorite");
    await useModelShortcuts.persist.rehydrate();
    expect(useModelShortcuts.getState().shortcuts[scope]).toEqual({
      recent: ["b", "d", "c"],
      favorites: ["c"],
    });
    record("host", "local", "c", "favorite");
    expect(useModelShortcuts.getState().shortcuts[scope].favorites).toEqual([]);
  });

  it("isolates hosts and providers even with separators and identical model names", () => {
    const { record } = useModelShortcuts.getState();
    record("one:two", "three", "fast", "favorite");
    record("one", "two:three", "fast", "select");
    const { shortcuts } = useModelShortcuts.getState();
    expect(shortcuts[modelScope("one:two", "three")]).toEqual({ favorites: ["fast"], recent: [] });
    expect(shortcuts[modelScope("one", "two:three")]).toEqual({ favorites: [], recent: ["fast"] });
    expect(shortcuts[modelScope(null, "three")]).toBeUndefined();
  });
});
