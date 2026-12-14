import { mkdirSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ensurePreviewConfig, preparePreview, latestPortableBuild } from "./preview.js";

describe("Oh My Paseo portable preview", () => {
  const roots: string[] = [];
  it("only reveals the latest complete Windows build next to a checkout build", async () => {
    const { root } = fixture();
    const dir = (r: number) =>
      path.join(root, "artifacts", "oh-my-paseo-r" + r, "windows", "win-unpacked");
    for (const r of [8, 10, 11, 12, 13]) {
      mkdirSync(path.join(dir(r), "resources"), { recursive: true });
      writeFileSync(
        path.join(dir(r), "oh-my-paseo.json"),
        JSON.stringify({ product: "Oh My Paseo", revision: r === 12 ? 9 : r }),
      );
      if (r !== 11)
        for (const file of ["UseThisVersion.cmd", "Oh My Paseo.exe", "resources/app.asar"])
          if (r === 13 && file === "resources/app.asar") mkdirSync(path.join(dir(r), file));
          else writeFileSync(path.join(dir(r), file), "fixture");
    }
    expect(await latestPortableBuild(path.join(dir(9), "Oh My Paseo.exe"))).toEqual({
      revision: 10,
      script: path.join(dir(10), "UseThisVersion.cmd"),
    });
    expect(await latestPortableBuild(path.join(dir(10), "Oh My Paseo.exe"))).toBeNull();
    writeFileSync(path.join(dir(13), "resources", "app.asar", "package.json"), "{}");
    expect(await latestPortableBuild(path.join(dir(10), "Oh My Paseo.exe"))).toEqual({
      revision: 13,
      script: path.join(dir(13), "UseThisVersion.cmd"),
    });
    expect(await latestPortableBuild(path.join(root, "Downloads", "Oh My Paseo.exe"))).toBeNull();
  });
  function fixture() {
    const root = mkdtempSync(path.join(tmpdir(), "paseo preview "));
    roots.push(root);
    const exe = path.join(root, "Oh My Paseo.exe");
    writeFileSync(exe, "");
    const env: NodeJS.ProcessEnv = {
      LOCALAPPDATA: root,
      OH_MY_PASEO_PREVIEW: "1",
      PASEO_HOME: path.join(root, "daily"),
      PASEO_ELECTRON_USER_DATA_DIR: path.join(root, "daily-desktop"),
      PASEO_LISTEN: "0.0.0.0:6767",
      PASEO_RELAY_ENABLED: "1",
      PASEO_DISABLE_SINGLE_INSTANCE_LOCK: "1",
      Paseo_Password: "ignored",
    };
    return { root, exe, env };
  }

  afterEach(() => {
    for (const dir of roots.splice(0)) rmSync(dir, { force: true, recursive: true });
  });

  it("leaves a normal launch unchanged", () => {
    const { env, exe } = fixture();
    delete env.OH_MY_PASEO_PREVIEW;
    const original = { ...env };
    expect(preparePreview(env, exe)).toBeNull();
    expect(env).toEqual(original);
  });

  it("clears inherited overrides and never reads or seeds the daily home", () => {
    const { root, exe, env } = fixture();
    const id = preparePreview(env, exe);
    expect(id).toMatch(/^[a-f0-9]{16}$/);
    const base = path.join(root, "Oh My Paseo", "Previews", String(id));
    expect(env).toEqual({
      LOCALAPPDATA: root,
      PASEO_HOME: path.join(base, "daemon"),
      PASEO_ELECTRON_USER_DATA_DIR: path.join(base, "desktop"),
    });
    expect(existsSync(path.join(root, "daily"))).toBe(false);
    expect(existsSync(path.join(base, "desktop"))).toBe(true);
    expect(existsSync(path.join(base, "daemon"))).toBe(true);
  });

  it("reuses a profile on rebuild and separates copies of the same version", () => {
    const { exe, env } = fixture();
    const other = fixture();
    const a = { ...env };
    const b = { ...env };
    const id = preparePreview(a, exe);
    writeFileSync(exe, "new version");
    expect(preparePreview({ ...env }, exe)).toBe(id);
    expect(preparePreview(b, other.exe)).not.toBe(id);
    expect(b.PASEO_HOME).not.toBe(a.PASEO_HOME);
    expect(b.PASEO_ELECTRON_USER_DATA_DIR).not.toBe(a.PASEO_ELECTRON_USER_DATA_DIR);
  });

  it("persists the loopback policy without replacing existing settings", () => {
    const { env, exe } = fixture();
    preparePreview(env, exe);
    const home = env.PASEO_HOME!;
    const file = path.join(home, "config.json");
    ensurePreviewConfig(home);
    const config = JSON.parse(readFileSync(file, "utf8"));
    expect(config.daemon).toEqual({ listen: "127.0.0.1:0", relay: { enabled: false } });
    expect(config.features).toEqual({
      dictation: { enabled: false },
      voiceMode: { enabled: false },
    });
    const customized = JSON.stringify({ ...config, theme: "dark" });
    writeFileSync(file, customized);
    ensurePreviewConfig(home);
    expect(readFileSync(file, "utf8")).toBe(customized);
    for (const daemon of [
      { listen: "127.0.0.1:6767", relay: { enabled: false } },
      { listen: "127.0.0.1:0", relay: { enabled: true } },
    ]) {
      writeFileSync(file, JSON.stringify({ daemon }));
      expect(() => ensurePreviewConfig(home)).toThrow("preview network");
    }
  });

  it("refuses an invalid preview root instead of falling back to the daily profile", () => {
    const { exe, env } = fixture();
    delete env.LOCALAPPDATA;
    expect(() => preparePreview(env, exe)).toThrow("preview data directory");
  });
});
