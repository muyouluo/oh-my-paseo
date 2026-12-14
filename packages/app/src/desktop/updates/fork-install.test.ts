import { beforeEach, describe, expect, it, vi } from "vitest";
import { useForkUpdates } from "./fork-install";
import { currentRevision, readForkUpdate } from "./oh-my-paseo";

const mocks = vi.hoisted(() => ({ platform: { OS: "web" }, invoke: vi.fn(), installer: vi.fn() }));
vi.mock("react-native", () => ({ Platform: mocks.platform }));
vi.mock("@/desktop/host", () => ({ isElectronRuntime: () => true }));
vi.mock("@/desktop/electron/invoke", () => ({ invokeDesktopCommand: mocks.invoke }));
vi.mock("expo-modules-core", () => ({ requireNativeModule: () => ({ install: mocks.installer }) }));

const get = useForkUpdates.getState;
beforeEach(() => {
  useForkUpdates.setState({ phase: "idle", update: null });
  mocks.platform.OS = "web";
  mocks.invoke.mockReset();
  mocks.installer.mockReset();
});
describe("Oh My Paseo in-app updates", () => {
  it("waits only with consent, preserves the decision on another busy check and can cancel", async () => {
    mocks.invoke
      .mockResolvedValueOnce({ kind: "install", revision: 13 })
      .mockResolvedValue({ kind: "busy", count: 1 });
    await get().check();
    await get().apply();
    expect(get().phase).toBe("busy");
    await get().apply();
    expect(mocks.invoke).toHaveBeenCalledTimes(2);
    get().toggleWait();
    await get().apply();
    expect(get().phase).toBe("queued");
    get().toggleWait();
    expect(get().phase).toBe("idle");
    mocks.invoke.mockResolvedValueOnce({ kind: "restarting" });
    await get().apply();
    expect(get().phase).toBe("restarting");
    expect(mocks.invoke).toHaveBeenLastCalledWith("oh_my_paseo_apply", { revision: 13 });
  });
  it("switches an older local host only after a deliberate action", async () => {
    mocks.invoke
      .mockResolvedValueOnce({ kind: "migrate", serverId: "local" })
      .mockResolvedValueOnce({ kind: "busy", count: 1 })
      .mockResolvedValueOnce({ kind: "migrated" });
    await get().check(true);
    await get().check(true);
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    await get().apply();
    get().toggleWait();
    await get().apply();
    expect(mocks.invoke).toHaveBeenLastCalledWith("oh_my_paseo_apply", { revision: 0 });
    expect(get().phase).toBe("migrated");
    expect(get().update).toBeNull();
  });
  it.each(["idle", "busy", "queued", "failed"] as const)(
    "withdraws a stale %s prompt only for the same upgraded, desktop-managed host",
    async (phase) => {
      useForkUpdates.setState({ phase, update: { kind: "migrate", serverId: "local" } });
      const info = { serverId: "local", desktopManaged: true, ohMyPaseoRevision: currentRevision };
      get().observeHost({ ...info, serverId: "remote" });
      get().observeHost({ ...info, desktopManaged: false });
      get().observeHost({ ...info, ohMyPaseoRevision: currentRevision - 1 });
      expect(get().phase).toBe(phase);
      get().observeHost(info);
      expect(get().phase).toBe("migrated");
      expect(get().update).toBeNull();
      await get().apply();
      expect(mocks.invoke).not.toHaveBeenCalled();
    },
  );
  it("ignores a late migration error after the upgraded host has reconnected", async () => {
    useForkUpdates.setState({ update: { kind: "migrate", serverId: "local" } });
    mocks.invoke.mockRejectedValueOnce(new Error("No legacy host selected"));
    const pending = get().apply();
    get().observeHost({
      serverId: "local",
      desktopManaged: true,
      ohMyPaseoRevision: currentRevision,
    });
    await pending;
    expect(get().phase).toBe("migrated");
    expect(get().update).toBeNull();
  });
  it("keeps preview builds isolated and silent checks quiet", async () => {
    mocks.invoke
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ kind: "preview" });
    await get().check(true);
    expect(get().phase).toBe("idle");
    await get().check();
    await get().apply();
    expect(mocks.invoke).toHaveBeenCalledTimes(2);
    expect(get().update?.kind).toBe("preview");
  });
  it("does not report success if verification fails or launch duplicate installs", async () => {
    mocks.invoke
      .mockResolvedValueOnce({ kind: "install", revision: 12 })
      .mockRejectedValueOnce(new Error("invalid"));
    await get().check();
    await Promise.all([get().apply(), get().apply()]);
    expect(mocks.invoke).toHaveBeenCalledTimes(2);
    expect(get().phase).toBe("failed");
  });
  it("requires a valid asset SHA-256 before opening the Android installer", async () => {
    mocks.platform.OS = "android";
    const digest = "a".repeat(64);
    const apk = (value: string) =>
      readForkUpdate(
        "android",
        {
          tag_name: "oh-my-paseo-r12",
          draft: false,
          prerelease: false,
          assets: [{ name: "Oh-My-Paseo-r12-android.apk", digest: value }],
        },
        11,
      );
    useForkUpdates.setState({ update: apk("sha256:123") });
    await get().apply();
    expect(get().phase).toBe("failed");
    expect(mocks.installer).not.toHaveBeenCalled();
    useForkUpdates.setState({ update: apk("sha256:" + digest) });
    mocks.installer.mockResolvedValueOnce("permission").mockResolvedValueOnce("opened");
    await get().apply();
    expect(get().phase).toBe("permission");
    await get().apply();
    expect(mocks.installer).toHaveBeenCalledWith(12, digest);
    expect(get().phase).toBe("idle");
  });
});
