import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import path from "node:path";
import { homedir } from "node:os";
import { createForkUpdateHandlers } from "./oh-my-paseo-update.js";

const host = vi.hoisted(() => ({ read: vi.fn(), list: vi.fn(), image: vi.fn() }));
vi.mock("electron", () => ({ app: { isPackaged: true, getName: () => "Oh My Paseo" } }));
vi.mock("./cli/external.js", () => ({ runExternalCliJsonCommand: host.list }));
vi.mock("@getpaseo/server/daemon-control", () => ({
  readDaemonInstance: host.read,
  isSameDaemonInstance: (
    a: { pid: number; startedAt: number },
    b: { pid: number; startedAt: number },
  ) => a.pid === b.pid && a.startedAt === b.startedAt,
}));
vi.mock("node:child_process", () => ({ execFile: host.image, spawn: vi.fn() }));

const instance = { pid: 501, startedAt: 100, listen: "127.0.0.1:61001", serverId: "local" };
function harness() {
  const stop = vi.fn().mockResolvedValue(undefined);
  const start = vi.fn().mockResolvedValue(true);
  const commands = createForkUpdateHandlers({
    home: () => path.join(homedir(), ".paseo"),
    managed: async () => true,
    running: async () => true,
    start,
    stop,
  });
  return {
    stop,
    start,
    check: commands.oh_my_paseo_check,
    apply: () => commands.oh_my_paseo_apply({ revision: 0 }),
  };
}

describe.runIf(process.platform === "win32")("legacy host handover", () => {
  beforeEach(() => {
    vi.stubEnv("PASEO_ELECTRON_USER_DATA_DIR", undefined);
    host.read.mockReset().mockResolvedValue(instance);
    host.list.mockReset().mockResolvedValue([]);
    host.image
      .mockReset()
      .mockImplementation((_exe, _args, _options, done) =>
        done(null, { stdout: "C:/old/Paseo Umbra.exe" }),
      );
  });
  afterEach(() => vi.unstubAllEnvs());
  it("keeps the current host live when a task starts between the probes", async () => {
    const c = harness();
    expect(await c.check()).toEqual({ kind: "migrate", serverId: "local" });
    host.list.mockResolvedValueOnce([]).mockResolvedValueOnce([{ status: "running" }]);
    expect(await c.apply()).toEqual({ kind: "busy", count: 1 });
    expect(c.stop).not.toHaveBeenCalled();
    expect(c.start).not.toHaveBeenCalled();
    expect(await c.apply()).toEqual({ kind: "migrated" });
    expect(c.stop).toHaveBeenCalledExactlyOnceWith(instance);
    expect(c.start).toHaveBeenCalledTimes(1);
    await expect(c.apply()).rejects.toThrow();
  });
  it("does not stop a replacement process, even if Windows reuses the PID", async () => {
    const c = harness();
    await c.check();
    host.read.mockResolvedValue({ ...instance, startedAt: 150 });
    await expect(c.apply()).rejects.toThrow();
    expect(c.stop).not.toHaveBeenCalled();
  });
  it("does not upgrade on malformed responses or inaccessible task state", async () => {
    const c = harness();
    await c.check();
    host.list.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("offline"));
    await expect(c.apply()).rejects.toThrow();
    await expect(c.apply()).rejects.toThrow();
    expect(c.stop).not.toHaveBeenCalled();
  });
  it("never probes an active installation from a preview", async () => {
    vi.stubEnv("PASEO_ELECTRON_USER_DATA_DIR", "qa-profile");
    const c = harness();
    expect(await c.check()).toEqual({ kind: "preview" });
    await expect(c.apply()).rejects.toThrow();
    expect(host.read).not.toHaveBeenCalled();
    expect(c.stop).not.toHaveBeenCalled();
  });
});
