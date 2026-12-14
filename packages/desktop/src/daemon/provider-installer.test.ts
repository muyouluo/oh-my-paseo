import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createProviderInstaller,
  providerEnvironment,
  stageDirectory,
  downloadVerified,
} from "./provider-installer.js";

let home: string;
beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), "paseo tools "));
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(home, { recursive: true, force: true });
});

function setup(enabled = true, managed = true) {
  const install = vi.fn(async () => {});
  const handlers = createProviderInstaller({
    enabled,
    status: async () => ({ home, status: "running", desktopManaged: managed, serverId: "local" }),
    install,
  });
  return { ...handlers, install };
}

describe("local provider installation", () => {
  it("offers a sign-in command only after a local CLI has been installed", async () => {
    const list = setup().oh_my_paseo_provider_installers;
    expect(await list({ serverId: "other" })).toEqual([]);
    const args = { serverId: "local" };
    const providers = await list(args);
    expect(providers).toHaveLength(8);
    expect(providers.every((row) => row.command === null)).toBe(true);
    const dir = path.join(home, "tools", "agents", "antigravity", "bin");
    await mkdir(dir, { recursive: true });
    const executable = path.join(dir, "agy.exe");
    await writeFile(executable, "fixture");
    expect((await list(args)).find((row) => row.provider === "antigravity")?.command).toBe(
      "& '" + executable.replaceAll("'", "''") + "' login",
    );
  });

  it("accepts only a managed local host and a known package selected by the desktop", async () => {
    const args = { serverId: "local", provider: "antigravity" };
    for (const instance of [setup(false), setup(true, false), setup()]) {
      for (const input of [
        { ...args, serverId: "remote" },
        { ...args, provider: "constructor" },
        { ...args, provider: "foo" },
        { ...args, command: "echo test" },
        { ...args, url: "https://example.org" },
      ]) {
        await expect(instance.oh_my_paseo_install_provider(input)).resolves.toEqual({
          error: "unavailable",
        });
      }
      expect(instance.install).not.toHaveBeenCalled();
    }
    expect(await setup(false).oh_my_paseo_install_provider(args)).toEqual({ error: "unavailable" });
    expect(await setup(true, false).oh_my_paseo_install_provider(args)).toEqual({
      error: "unavailable",
    });
  });

  it("shares one installation per tool and allows retry after a failure", async () => {
    const instance = setup();
    const args = { serverId: "local", provider: "antigravity" };
    const run = () => instance.oh_my_paseo_install_provider(args);
    instance.install.mockRejectedValueOnce(new Error("private details"));
    expect(await Promise.all([run(), run()])).toEqual([{ error: "failed" }, { error: "failed" }]);
    expect(instance.install).toHaveBeenCalledTimes(1);
    expect(await run()).toEqual({ error: null });
    expect(instance.install).toHaveBeenCalledTimes(2);
  });

  it("keeps system commands first and does not change the process PATH", () => {
    const base = { Path: "system", OTHER: "unchanged" };
    const env = providerEnvironment(base, home);
    expect(env.Path?.split(";")[0]).toBe("system");
    expect(env.Path).toContain(path.join(home, "tools", "agents", "antigravity", "bin"));
    expect(env.PATH).toBeUndefined();
    expect(base.Path).toBe("system");
  });

  it("never exposes a partial install or replaces a previous one", async () => {
    const dir = path.join(home, "agent");
    await expect(
      stageDirectory(dir, async (stage) => {
        await writeFile(path.join(stage, "cli"), "partial");
        throw new Error("failed");
      }),
    ).rejects.toThrow("failed");
    await expect(readFile(path.join(dir, "cli"))).rejects.toMatchObject({ code: "ENOENT" });
    await mkdir(dir);
    await writeFile(path.join(dir, "cli"), "previous");
    await expect(
      stageDirectory(dir, async (stage) => writeFile(path.join(stage, "cli"), "new")),
    ).rejects.toThrow();
    expect(await readFile(path.join(dir, "cli"), "utf8")).toBe("previous");
  });

  it("rejects a corrupted artifact before execution", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("corrupted")),
    );
    await expect(
      downloadVerified("https://example.org/file", path.join(home, "file"), "0".repeat(64)),
    ).rejects.toThrow("integrity");
  });
});
