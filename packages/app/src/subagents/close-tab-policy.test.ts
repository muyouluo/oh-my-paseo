import { describe, expect, it } from "vitest";
import { resolveCloseAgentTabPolicy } from "./close-tab-policy";

describe("resolveCloseAgentTabPolicy", () => {
  it("keeps root sessions running", () => {
    expect(resolveCloseAgentTabPolicy({ parentAgentId: null })).toEqual({
      kind: "local",
    });
  });

  it("keeps subagent tab close release-label", () => {
    expect(resolveCloseAgentTabPolicy({ parentAgentId: "parent-agent" })).toEqual({
      kind: "release-label",
    });
  });

  it("does not mutate an unknown session", () => {
    expect(resolveCloseAgentTabPolicy(null)).toEqual({ kind: "local" });
    expect(resolveCloseAgentTabPolicy(undefined)).toEqual({ kind: "local" });
  });
});
