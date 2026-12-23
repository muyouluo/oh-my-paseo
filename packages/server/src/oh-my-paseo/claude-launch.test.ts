import { describe, expect, it } from "vitest";
import { withLauncher } from "./claude-launch.js";

const launcher = "C:\\Program Files\\Claude\\claude.cmd";
const settings = (command: string) => ({
  runtimeSettings: {
    command: { mode: "replace" as const, argv: [command, "--verbose"] },
    env: { EXAMPLE: "unchanged" },
  },
  cwd: "workspace",
});

describe("Claude launcher adapter", () => {
  it.each(["claude", "CLAUDE.CMD"])(
    "uses the resolved binary for %s without changing the caller",
    (name) => {
      const original = settings(name);
      expect(withLauncher(original, launcher, "win32")).toEqual(settings(launcher));
      expect(original).toEqual(settings(name));
    },
  );

  it("leaves wrappers, relative paths, other platforms and append mode alone", () => {
    const wrapper = settings("custom-wrapper");
    expect(withLauncher(wrapper, launcher, "win32")).toBe(wrapper);
    const original = settings("claude");
    expect(withLauncher(original, "bin\\claude.exe", "win32")).toBe(original);
    expect(withLauncher(original, launcher, "linux")).toBe(original);
    const append = {
      runtimeSettings: { command: { mode: "append" as const, args: ["--verbose"] } },
    };
    expect(withLauncher(append, launcher, "win32")).toBe(append);
  });
});
