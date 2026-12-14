import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  busyAgents,
  classifyImage,
  remoteRevision,
  verifySetup,
  createForkUpdateHandlers,
} from "./oh-my-paseo-update.js";

vi.mock("electron", () => ({ app: { isPackaged: false } }));
vi.mock("./cli/external.js", () => ({ runExternalCliJsonCommand: vi.fn() }));

describe("Windows update safeguards", () => {
  it("recognizes running, starting, waiting and background work, ignoring completed tasks", () => {
    expect(
      busyAgents([
        { status: "idle" },
        { status: "error" },
        { status: "closed" },
        { status: "idle", backgroundWork: { count: 2, runningCount: 0 } },
      ]),
    ).toBe(0);
    expect(
      busyAgents([
        { status: "running" },
        { status: "initializing" },
        { status: "idle", waitingOn: 1 },
        { status: "idle", backgroundWork: { count: 2 } },
        { status: "idle", backgroundWork: { count: 2, runningCount: 1 } },
      ]),
    ).toBe(5);
    expect(() => busyAgents([{ status: "unknown" }])).toThrow();
    expect(() => busyAgents(null)).toThrow();
  });
  it("does not claim an external CLI daemon or an unrelated desktop", () => {
    expect(classifyImage("C:/A/Paseo Umbra.exe", false)).toBe("legacy");
    expect(classifyImage("C:/A/OH MY PASEO.EXE", true)).toBe("managed");
    expect(classifyImage("C:/A/Oh My Paseo.exe", false)).toBe("external");
    expect(classifyImage("C:/A/node.exe", true)).toBe("external");
  });
  it("requires both matching release assets in a stable release", () => {
    const assets = ["", ".sig"].map((s) => ({ name: "Oh-My-Paseo-r12-setup.exe" + s }));
    const release = { tag_name: "oh-my-paseo-r12", draft: false, prerelease: false, assets };
    expect(remoteRevision(release)).toBe(12);
    for (const patch of [
      { draft: true },
      { prerelease: true },
      { tag_name: "oh-my-paseo-r13" },
      { tag_name: "v1" },
      { assets: assets.slice(0, 1) },
    ]) {
      expect(() => remoteRevision({ ...release, ...patch })).toThrow();
    }
  });
  it("binds signatures to the public key, exact revision, and setup bytes", () => {
    const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const modulus = keys.publicKey.export({ format: "jwk" }).n ?? "";
    const hash = "1".repeat(64);
    const signature = sign("sha256", Buffer.from("Oh My Paseo R12 " + hash), keys.privateKey);
    expect(verifySetup(12, hash, signature, modulus)).toBe(true);
    expect(verifySetup(13, hash, signature, modulus)).toBe(false);
    expect(verifySetup(12, "0".repeat(64), signature, modulus)).toBe(false);
    expect(verifySetup(12, hash, Buffer.from("fake"), modulus)).toBe(false);
  });
  it("keeps the update IPC inert outside the packaged fork", async () => {
    const stop = vi.fn();
    const handlers = createForkUpdateHandlers({
      home: vi.fn(),
      managed: vi.fn(),
      running: vi.fn(),
      start: vi.fn(),
      stop,
    });
    expect(await handlers.oh_my_paseo_check()).toEqual({ kind: "preview" });
    await expect(handlers.oh_my_paseo_apply({ revision: 0 })).rejects.toThrow();
    expect(stop).not.toHaveBeenCalled();
  });
});
