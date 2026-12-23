import { chmodSync, copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createTempDirSync, removeTempDir } from "../test-utils/temp-dir.js";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";

import { readFileSync } from "node:fs";
import {
  executableExists,
  findExecutable,
  invalidateExecutableCache,
} from "./executable-resolution.js";
import { getCachedOrInFlightExecutable } from "./cache.js";
import { windowsExecutableResolution } from "./windows.js";
import { isPlatform } from "../test-utils/platform.js";
import { execCommand } from "../utils/spawn.js";

const originalEnv = {
  PATH: process.env.PATH,
  PATHEXT: process.env.PATHEXT,
};
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = createTempDirSync("paseo-executable-test-", { cleanup: "manual" });
  tempDirs.push(dir);
  return dir;
}

function prependPath(...dirs: string[]): void {
  process.env.PATH = [...dirs, originalEnv.PATH].filter(Boolean).join(path.delimiter);
}

function writeExecutable(filePath: string, content: string): string {
  writeFileSync(filePath, content);
  if (!isPlatform("win32")) {
    chmodSync(filePath, 0o755);
  }
  return filePath;
}

function writeBrokenAbsoluteFixture(dir: string): string {
  const filePath = isPlatform("win32") ? path.join(dir, "broken.exe") : path.join(dir, "broken");
  writeFileSync(filePath, "not executable");
  if (!isPlatform("win32")) {
    chmodSync(filePath, 0o644);
  }
  return filePath;
}

function expectWindowsPathsEqual(actual: string | null, expected: string): void {
  expect(actual?.toLowerCase()).toBe(expected.toLowerCase());
}

afterEach(async () => {
  vi.useRealTimers();
  invalidateExecutableCache();
  process.env.PATH = originalEnv.PATH;
  process.env.PATHEXT = originalEnv.PATHEXT;
  for (const dir of tempDirs.splice(0)) {
    await removeTempDir(dir);
  }
});

describe("findExecutable", () => {
  describe.skipIf(isPlatform("win32"))("caching, deduplication, and invalidation", () => {
    test("caches positive resolutions within TTL, deduplicates concurrent calls, and invalidates explicitly", async () => {
      const dir = makeTempDir();
      const countFile = path.join(dir, "probe-count.txt");
      const cmdPath = writeExecutable(
        path.join(dir, "cached-cmd"),
        `#!/bin/sh\necho x >> ${JSON.stringify(countFile)}\nexit 0\n`,
      );
      const env = { PATH: dir };

      // Concurrent calls coalesce onto a single `--version` probe.
      const concurrent = await Promise.all([
        findExecutable("cached-cmd", { env }),
        findExecutable("cached-cmd", { env }),
        findExecutable("cached-cmd", { env }),
      ]);
      expect(concurrent).toEqual([cmdPath, cmdPath, cmdPath]);
      expect(readFileSync(countFile, "utf8").trim().split("\n")).toHaveLength(1);

      // Subsequent call within TTL hits the cache with zero additional probes.
      await expect(findExecutable("cached-cmd", { env })).resolves.toBe(cmdPath);
      expect(readFileSync(countFile, "utf8").trim().split("\n")).toHaveLength(1);

      // Explicit invalidation forces a fresh probe.
      invalidateExecutableCache(cmdPath);
      await expect(findExecutable("cached-cmd", { env })).resolves.toBe(cmdPath);
      expect(readFileSync(countFile, "utf8").trim().split("\n")).toHaveLength(2);
    });

    test("caches negative misses briefly and discovers newly installed binaries after TTL expiry or invalidation", async () => {
      const dir = makeTempDir();
      const env = { PATH: dir };
      const binPath = path.join(dir, "late-installed-cmd");

      vi.useFakeTimers({ shouldAdvanceTime: false });
      vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));

      await expect(findExecutable("late-installed-cmd", { env, probe: false })).resolves.toBeNull();

      // Install the executable right after the negative lookup.
      writeExecutable(binPath, "#!/bin/sh\nexit 0\n");

      // Within the 15s negative TTL, the miss remains cached.
      vi.advanceTimersByTime(10_000);
      await expect(findExecutable("late-installed-cmd", { env, probe: false })).resolves.toBeNull();

      // After the 15s negative TTL expires, the new binary is discovered.
      vi.advanceTimersByTime(6_000);
      await expect(findExecutable("late-installed-cmd", { env, probe: false })).resolves.toBe(
        binPath,
      );
    });

    test("keys cache entries by PATH and probe mode so distinct lookups do not collide", async () => {
      const dirA = makeTempDir();
      const dirB = makeTempDir();
      const binA = writeExecutable(path.join(dirA, "dual-cmd"), "#!/bin/sh\nexit 0\n");
      const binB = writeExecutable(path.join(dirB, "dual-cmd"), "#!/bin/sh\nexit 0\n");

      await expect(findExecutable("dual-cmd", { env: { PATH: dirA }, probe: false })).resolves.toBe(
        binA,
      );
      await expect(findExecutable("dual-cmd", { env: { PATH: dirB }, probe: false })).resolves.toBe(
        binB,
      );
    });

    test("evicts a cached positive hit immediately when the binary is deleted from disk", async () => {
      const dir = makeTempDir();
      const binPath = writeExecutable(path.join(dir, "ephemeral-cmd"), "#!/bin/sh\nexit 0\n");
      const env = { PATH: dir };

      await expect(findExecutable("ephemeral-cmd", { env })).resolves.toBe(binPath);

      rmSync(binPath);

      await expect(findExecutable("ephemeral-cmd", { env })).resolves.toBeNull();
    });

    test("invalidates cached resolution when execCommand fails with ENOENT", async () => {
      const dir = makeTempDir();
      const binPath = writeExecutable(path.join(dir, "launch-fail-cmd"), "#!/bin/sh\nexit 0\n");
      const env = { PATH: dir };

      await expect(findExecutable("launch-fail-cmd", { env })).resolves.toBe(binPath);
      rmSync(binPath);
      await expect(execCommand(binPath, ["--version"])).rejects.toMatchObject({ code: "ENOENT" });

      // Recreating the binary after ENOENT invalidation discovers it without waiting for TTL.
      writeExecutable(binPath, "#!/bin/sh\nexit 0\n");
      await expect(findExecutable("launch-fail-cmd", { env })).resolves.toBe(binPath);
    });

    test("never caches lookup rejections as negative misses", async () => {
      let attempts = 0;
      const key = JSON.stringify(["test-error-no-cache"]);
      async function rejectLookup(): Promise<string | null> {
        attempts += 1;
        throw Object.assign(new Error("EACCES reading PATH"), { code: "EACCES" });
      }
      async function resolveLookup(): Promise<string | null> {
        attempts += 1;
        return "/usr/bin/recovered-cmd";
      }

      await expect(getCachedOrInFlightExecutable(key, "failing-cmd", rejectLookup)).rejects.toThrow(
        "EACCES reading PATH",
      );
      await expect(getCachedOrInFlightExecutable(key, "failing-cmd", resolveLookup)).resolves.toBe(
        "/usr/bin/recovered-cmd",
      );
      expect(attempts).toBe(2);
    });
  });

  test("Windows resolution accepts async exists checks and skips WinGet scan when PATH matches", async () => {
    const probeExecutable = vi.fn(async () => true);
    const exists = vi.fn(async (candidate: string) => candidate === "C:\\tools\\codex.exe");

    await expect(
      windowsExecutableResolution.find("codex", {
        enumeratePathCandidates: async () => ["C:\\tools\\codex.exe"],
        probeExecutable,
        exists,
        localAppData: "C:\\nonexistent-winget-root",
        probeTimeoutMs: 100,
      }),
    ).resolves.toBe("C:\\tools\\codex.exe");
    expect(probeExecutable).toHaveBeenCalledTimes(1);
    expect(exists).toHaveBeenCalledTimes(1);
  });

  describe.skipIf(isPlatform("win32"))("POSIX", () => {
    test("finds an extensionless executable and skips an earlier non-executable candidate", async () => {
      const executableDir = makeTempDir();
      const nonExecutableDir = makeTempDir();
      const executable = writeExecutable(path.join(executableDir, "foo"), "#!/bin/sh\necho 0.1\n");
      const nonExecutable = path.join(nonExecutableDir, "foo");
      writeFileSync(nonExecutable, "#!/bin/sh\necho broken\n");
      chmodSync(nonExecutable, 0o644);
      prependPath(nonExecutableDir, executableDir);

      await expect(findExecutable("foo")).resolves.toBe(executable);
    });

    test("ignores relative PATH entries when resolving a bare command name", async () => {
      const dir = makeTempDir();
      const previousCwd = process.cwd();
      writeExecutable(path.join(dir, "rel-only-cmd"), "#!/bin/sh\necho 0.1\n");
      process.chdir(dir);
      try {
        process.env.PATH = [".", originalEnv.PATH].filter(Boolean).join(path.delimiter);
        await expect(findExecutable("rel-only-cmd")).resolves.toBeNull();
      } finally {
        process.chdir(previousCwd);
      }
    });
  });

  describe.runIf(isPlatform("win32"))("Windows", () => {
    test("returns a working .cmd when an invalid .exe candidate appears first", async () => {
      const dir = makeTempDir();
      process.env.PATHEXT = [".EXE", ".CMD"].join(path.delimiter);
      const brokenExe = path.join(dir, "foo.exe");
      const cmd = writeExecutable(path.join(dir, "foo.cmd"), "@echo off\r\necho 0.1\r\n");
      writeFileSync(brokenExe, "");
      prependPath(dir);

      expectWindowsPathsEqual(await findExecutable("foo"), cmd);
    });

    test("returns null when the only candidate is a broken .exe", async () => {
      const dir = makeTempDir();
      process.env.PATHEXT = ".EXE";
      writeFileSync(path.join(dir, "foo.exe"), "");
      prependPath(dir);

      await expect(findExecutable("foo")).resolves.toBeNull();
    });

    test("returns a .cmd when it is the only candidate", async () => {
      const dir = makeTempDir();
      process.env.PATHEXT = ".CMD";
      const cmd = writeExecutable(path.join(dir, "foo.cmd"), "@echo off\r\necho 0.1\r\n");
      prependPath(dir);

      expectWindowsPathsEqual(await findExecutable("foo"), cmd);
    });

    test("finds a .cmd for an extensionless absolute path", async () => {
      const dir = makeTempDir();
      const command = path.join(dir, "codex");
      const cmd = writeExecutable(`${command}.cmd`, "@echo off\r\necho 0.1\r\n");

      expectWindowsPathsEqual(await findExecutable(command), cmd);
    });

    test("does not probe fabricated absolute path extensions that do not exist", async () => {
      const dir = makeTempDir();
      const command = path.join(dir, "missing-command");

      await expect(findExecutable(command)).resolves.toBeNull();
    });

    test("finds native Claude Code when the desktop PATH omits the user bin directory", async () => {
      const profile = path.join(makeTempDir(), "Test User");
      const bin = path.join(profile, ".local", "bin");
      mkdirSync(bin, { recursive: true });
      const claude = path.join(bin, "claude.exe");
      copyFileSync(process.execPath, claude);
      const env = { PATH: makeTempDir(), USERPROFILE: profile, LOCALAPPDATA: makeTempDir() };
      expectWindowsPathsEqual(await findExecutable("claude", { env }), claude);
      expectWindowsPathsEqual(await findExecutable("CLAUDE.EXE", { env, probe: false }), claude);
      const winget = path.join(env.LOCALAPPDATA, "Microsoft", "WinGet", "Packages", "ClaudeCode");
      mkdirSync(winget, { recursive: true });
      const portable = path.join(winget, "claude.exe");
      writeFileSync(portable, "stub");
      expectWindowsPathsEqual(await findExecutable("claude", { env, probe: false }), portable);
    });

    test("prefers the provider's mixed-case Path over a fallback installation", async () => {
      const root = makeTempDir();
      const bin = path.join(root, "preferred");
      mkdirSync(bin);
      mkdirSync(path.join(root, "npm"));
      const preferred = writeExecutable(path.join(bin, "codex.cmd"), "@echo preferred\r\n");
      writeExecutable(path.join(root, "npm", "codex.cmd"), "@echo fallback\r\n");
      const env = { Path: bin, USERPROFILE: root, APPDATA: root, LOCALAPPDATA: root };
      expectWindowsPathsEqual(await findExecutable("codex", { env, probe: false }), preferred);
    });

    test("isolates the executable cache across provider environments with mixed-case Path", async () => {
      const env = { Path: makeTempDir(), LOCALAPPDATA: makeTempDir(), USERPROFILE: makeTempDir() };
      for (const dir of [makeTempDir(), makeTempDir()]) {
        const npm = path.join(dir, "npm");
        mkdirSync(npm);
        const command = writeExecutable(path.join(npm, "codex.cmd"), "@echo ok\r\n");
        expectWindowsPathsEqual(
          await findExecutable("codex", { env: { ...env, APPDATA: dir }, probe: false }),
          command,
        );
      }
    });

    test("finds a winget portable executable outside PATH", async () => {
      const originalLocalAppData = process.env.LOCALAPPDATA;
      const localAppData = makeTempDir();
      const packageDir = path.join(
        localAppData,
        "Microsoft",
        "WinGet",
        "Packages",
        "Anthropic.ClaudeCode_abc",
      );
      mkdirSync(packageDir, { recursive: true });
      const claude = path.join(packageDir, "claude.exe");
      copyFileSync(process.execPath, claude);
      process.env.LOCALAPPDATA = localAppData;
      process.env.PATH = makeTempDir();
      try {
        expectWindowsPathsEqual(await findExecutable("claude"), claude);
      } finally {
        process.env.LOCALAPPDATA = originalLocalAppData;
      }
    });

    test("respects PATH order when the working directory is listed later", async () => {
      const first = makeTempDir();
      const cwd = makeTempDir();
      const previousCwd = process.cwd();
      const preferred = writeExecutable(
        path.join(first, "ordered.cmd"),
        "@echo off\r\nexit /b 0\r\n",
      );
      writeExecutable(path.join(cwd, "ordered.cmd"), "@echo off\r\nexit /b 0\r\n");
      process.chdir(cwd);
      try {
        const env = {
          ...process.env,
          PATH: [first, cwd, first].join(path.delimiter),
          PATHEXT: ".CMD",
        };
        expectWindowsPathsEqual(await findExecutable("ordered", { env, probe: false }), preferred);
        expectWindowsPathsEqual(await findExecutable("ordered", { env }), preferred);
      } finally {
        process.chdir(previousCwd);
      }
    });

    test("keeps PATHEXT order within the first matching PATH directory", async () => {
      const first = makeTempDir();
      const second = makeTempDir();
      const exe = writeExecutable(path.join(first, "ordered.exe"), "");
      const cmd = writeExecutable(path.join(first, "ordered.cmd"), "");
      writeExecutable(path.join(second, "ordered.cmd"), "");
      const PATH = [first, second].join(path.delimiter);
      expectWindowsPathsEqual(
        await findExecutable("ordered", { env: { PATH, PATHEXT: ".CMD;.EXE" }, probe: false }),
        cmd,
      );
      expectWindowsPathsEqual(
        await findExecutable("ordered", { env: { PATH, PATHEXT: ".EXE;.CMD" }, probe: false }),
        exe,
      );
    });

    test("ignores commands in the current working directory when not explicitly on PATH", async () => {
      const repoDir = makeTempDir();
      const emptyPathDir = makeTempDir();
      const previousCwd = process.cwd();
      process.env.PATHEXT = [".EXE", ".CMD"].join(path.delimiter);
      writeExecutable(path.join(repoDir, "cwd-only-cmd.cmd"), "@echo off\r\necho 0.1\r\n");
      process.chdir(repoDir);
      try {
        process.env.PATH = emptyPathDir;
        await expect(findExecutable("cwd-only-cmd")).resolves.toBeNull();
      } finally {
        process.chdir(previousCwd);
      }
    });
  });

  test("returns an invokable absolute path", async () => {
    await expect(findExecutable(process.execPath)).resolves.toBe(process.execPath);
  });

  test("returns null for an absolute path that cannot spawn", async () => {
    const dir = makeTempDir();
    const fixture = writeBrokenAbsoluteFixture(dir);

    await expect(findExecutable(fixture)).resolves.toBeNull();
  });

  test("returns null when the command is not on PATH", async () => {
    const dir = makeTempDir();
    prependPath(dir);

    await expect(findExecutable("paseo-definitely-missing-command")).resolves.toBeNull();
  });

  test("Windows resolves per-user launchers after PATH and honors explicit paths", async () => {
    const local = makeTempDir();
    const roaming = makeTempDir();
    const profile = makeTempDir();
    const claude = path.join(profile, ".local", "bin", "claude.exe");
    const agy = path.join(local, "agy", "bin", "agy.exe");
    const redirected = path.join(
      local,
      "Packages",
      "OpenAI.Codex_2p2nqsd0c76g0",
      "LocalCache",
      "Local",
      "agy",
      "bin",
      "agy.exe",
    );
    const dsh = path.join(roaming, "npm", "dsh.cmd");
    const installed = new Set([redirected, dsh, claude, "broken"]);
    const find = (name: string, candidates: string[] = []) =>
      windowsExecutableResolution.find(name, {
        enumeratePathCandidates: async () => candidates,
        localAppData: local,
        appData: roaming,
        userProfile: profile,
        exists: (file) => installed.has(file),
        probeExecutable: async (file) => file !== "broken",
        probeTimeoutMs: 100,
      });
    expect(await find("agy", ["broken"])).toBe(redirected);
    expect(await find("dsh")).toBe(dsh);
    expect(await find("claude", ["broken"])).toBe(claude);
    expect(await find(path.join(local, "missing", "claude.exe"))).toBeNull();
    expect(await find(path.join(local, "missing", "agy"))).toBeNull();
    expect(await find("antigravity")).toBeNull();
    installed.add(agy);
    expect(await find("AGY.EXE")).toBe(agy);
    installed.add("custom");
    expect(await find("agy", ["custom"])).toBe("custom");
    expect(await find("claude", ["custom"])).toBe("custom");
  });

  test("Windows finds known agent installations outside PATH without changing explicit commands", async () => {
    const local = makeTempDir();
    const roaming = makeTempDir();
    const profile = makeTempDir();
    const installed = new Map([
      ["codex", path.join(roaming, "npm", "codex.cmd")],
      ["claude", path.join(roaming, "npm", "claude.cmd")],
      ["copilot", path.join(roaming, "npm", "copilot.cmd")],
      ["pi", path.join(roaming, "npm", "pi.cmd")],
      ["opencode", path.join(roaming, "npm", "opencode.cmd")],
      ["omp", path.join(local, "omp", "omp.exe")],
      ["hermes", path.join(local, "hermes", "bin", "hermes.exe")],
      ["cursor-agent", path.join(local, "cursor-agent", "cursor-agent.cmd")],
      ["kimi", path.join(profile, ".local", "bin", "kimi.exe")],
    ]);
    const files = new Set([...installed.values(), path.join(roaming, "npm", "unknown.cmd")]);
    const find = (name: string, candidates: string[] = []) =>
      windowsExecutableResolution.find(name, {
        enumeratePathCandidates: async () => candidates,
        localAppData: local,
        appData: roaming,
        userProfile: profile,
        exists: (file) => files.has(file),
        probeExecutable: async () => true,
        probeTimeoutMs: 100,
      });
    for (const [name, file] of installed) {
      expect(await find(name), name).toBe(file);
      expect(await find(path.basename(file).toUpperCase())).toBe(file);
      expect(await find(path.join(profile, "missing", name))).toBeNull();
    }
    expect(await find("codex.exe")).toBeNull();
    expect(await find("unknown")).toBeNull();
    const custom = path.join(profile, "preferred", "codex.exe");
    files.add(custom);
    expect(await find("codex", [custom])).toBe(custom);
  });

  test("conditional Windows probes compare distinct installations across PATH and fallbacks", async () => {
    const profile = makeTempDir();
    const native = path.join(profile, ".local", "bin", "claude.exe");
    const shim = path.join(profile, "claude.cmd");
    const installed = new Set([shim]);
    const probe = vi.fn(
      async (file: string, _timeout: number, multiple: boolean) => !multiple || file === native,
    );
    const find = () =>
      windowsExecutableResolution.find("claude", {
        enumeratePathCandidates: async () => [shim, shim.toUpperCase()],
        exists: async (file) => installed.has(file),
        localAppData: profile,
        appData: profile,
        userProfile: profile,
        probeExecutable: probe,
        compareInstallations: true,
        probeTimeoutMs: 100,
      });
    expect(await find()).toBe(shim);
    expect(probe).toHaveBeenCalledWith(shim, 100, false);
    installed.add(native);
    expect(await find()).toBe(native);
    expect(probe).toHaveBeenCalledWith(shim, 100, true);
  });

  test("Windows never searches relative user directories for agents", async () => {
    const probeExecutable = vi.fn(async () => true);
    await expect(
      windowsExecutableResolution.find("claude", {
        enumeratePathCandidates: async () => [],
        localAppData: "relative",
        appData: "relative",
        userProfile: "relative",
        exists: () => true,
        probeExecutable,
        probeTimeoutMs: 100,
      }),
    ).resolves.toBeNull();
    expect(probeExecutable).not.toHaveBeenCalled();
  });

  test("Windows resolution skips literal path candidates that do not exist", async () => {
    const probeExecutable = vi.fn(async () => true);

    await expect(
      windowsExecutableResolution.find("C:\\tools\\missing-command", {
        enumeratePathCandidates: async () => [],
        probeExecutable,
        exists: () => false,
        probeTimeoutMs: 100,
      }),
    ).resolves.toBeNull();
    expect(probeExecutable).not.toHaveBeenCalled();
  });

  test("probe: false resolves executables without spawning them and preserves Windows WinGet fallback", async () => {
    const dir = makeTempDir();
    const marker = path.join(dir, "spawned.txt");
    const cmdName = "paseo-no-probe-test";
    const binPath =
      process.platform === "win32" ? path.join(dir, `${cmdName}.cmd`) : path.join(dir, cmdName);
    if (process.platform === "win32") {
      writeFileSync(binPath, `@echo off\r\necho spawned > "${marker}"\r\n`, "utf8");
    } else {
      writeFileSync(binPath, `#!/bin/sh\necho spawned > ${JSON.stringify(marker)}\n`, "utf8");
      chmodSync(binPath, 0o755);
    }

    const resolved = await findExecutable(cmdName, { env: { PATH: dir }, probe: false });
    if (process.platform === "win32") {
      expect(resolved?.toLowerCase()).toBe(binPath.toLowerCase());
    } else {
      expect(resolved).toBe(binPath);
    }
    expect(existsSync(marker)).toBe(false);

    // Verify Windows WinGet package fallback works when probe: false.
    const wingetRoot = makeTempDir();
    const emptyPathDir = makeTempDir();
    const packageDir = path.join(wingetRoot, "Microsoft", "WinGet", "Packages", "Google.Agy");
    mkdirSync(packageDir, { recursive: true });
    const wingetExe = path.join(packageDir, "agy.exe");
    writeFileSync(wingetExe, "stub", "utf8");

    const originalPlatform = process.platform;
    Object.defineProperty(process, "platform", { value: "win32", writable: true });
    try {
      await expect(
        findExecutable("agy", {
          env: { PATH: emptyPathDir, LOCALAPPDATA: wingetRoot },
          probe: false,
        }),
      ).resolves.toBe(wingetExe);
    } finally {
      Object.defineProperty(process, "platform", { value: originalPlatform, writable: true });
    }
  });

  test("searches fallbackDirs only after PATH misses and keys cache by fallbackDirs", async () => {
    const emptyPathDir = makeTempDir();
    const primaryPathDir = makeTempDir();
    const fallbackDir = makeTempDir();
    const cmdName = "paseo-fallback-cmd";
    const fallbackBin = writeExecutable(
      path.join(fallbackDir, process.platform === "win32" ? `${cmdName}.cmd` : cmdName),
      process.platform === "win32" ? "@echo off\r\nexit /b 0\r\n" : "#!/bin/sh\nexit 0\n",
    );

    await expect(
      findExecutable(cmdName, { env: { PATH: emptyPathDir }, probe: false }),
    ).resolves.toBeNull();

    const resolvedFallback = await findExecutable(cmdName, {
      env: { PATH: emptyPathDir },
      fallbackDirs: [fallbackDir],
      probe: false,
    });
    expect(resolvedFallback?.toLowerCase()).toBe(fallbackBin.toLowerCase());

    const pathBin = writeExecutable(
      path.join(primaryPathDir, process.platform === "win32" ? `${cmdName}.cmd` : cmdName),
      process.platform === "win32" ? "@echo off\r\nexit /b 0\r\n" : "#!/bin/sh\nexit 0\n",
    );
    const resolvedPrimary = await findExecutable(cmdName, {
      env: { PATH: primaryPathDir },
      fallbackDirs: [fallbackDir],
      probe: false,
    });
    expect(resolvedPrimary?.toLowerCase()).toBe(pathBin.toLowerCase());
  });
});

describe("executableExists", () => {
  test("returns the path when it already exists", () => {
    const exists = (candidate: string) => candidate === "/usr/local/bin/codex";

    expect(executableExists("/usr/local/bin/codex", exists)).toBe("/usr/local/bin/codex");
  });

  test("on Windows, falls back to .exe, then .cmd for extensionless paths", () => {
    const originalPlatform = process.platform;
    Object.defineProperty(process, "platform", { value: "win32", writable: true });
    try {
      const exists = (candidate: string) => candidate === "C:\\tools\\codex.cmd";

      expect(executableExists("C:\\tools\\codex", exists)).toBe("C:\\tools\\codex.cmd");
    } finally {
      Object.defineProperty(process, "platform", { value: originalPlatform, writable: true });
    }
  });

  test("on Windows, ignores PowerShell scripts for extensionless paths", () => {
    const originalPlatform = process.platform;
    Object.defineProperty(process, "platform", { value: "win32", writable: true });
    try {
      const exists = (candidate: string) => candidate === "C:\\tools\\codex.ps1";

      expect(executableExists("C:\\tools\\codex", exists)).toBeNull();
    } finally {
      Object.defineProperty(process, "platform", { value: originalPlatform, writable: true });
    }
  });

  test("returns null when no matching path exists", () => {
    expect(executableExists("/missing/codex", () => false)).toBeNull();
  });
});
