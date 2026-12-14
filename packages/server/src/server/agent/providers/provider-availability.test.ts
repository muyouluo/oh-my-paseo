import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";

import { createTestLogger } from "../../../test-utils/test-logger.js";
import type { AgentProvider } from "../agent-sdk-types.js";
import { AgentManager } from "../agent-manager.js";
import { AgentStorage } from "../agent-storage.js";

import { ClaudeAgentClient } from "./claude/agent.js";
import { probeClaudeLaunchVersion } from "./claude/query.js";
import { CodexAppServerAgentClient, findDefaultCodexBinary } from "./codex-app-server-agent.js";
import { OpenCodeAgentClient } from "./opencode-agent.js";
import { CopilotACPAgentClient } from "./copilot-acp-agent.js";
import { OmpAgentClient } from "./omp/agent.js";
import { PiRpcAgentClient } from "./pi/agent.js";

const originalEnv = {
  APPDATA: process.env.APPDATA,
  USERPROFILE: process.env.USERPROFILE,
  LOCALAPPDATA: process.env.LOCALAPPDATA,
  PATH: process.env.PATH,
  PATHEXT: process.env.PATHEXT,
};
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function isolatePathTo(dir: string): void {
  process.env.PATH = dir;
  if (process.platform === "win32") {
    process.env.PATHEXT = ".CMD";
    process.env.APPDATA = dir;
    process.env.USERPROFILE = dir;
    process.env.LOCALAPPDATA = dir;
  }
}

afterEach(() => {
  for (const [name, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  for (const dir of tempDirs.splice(0)) {
    // Windows can briefly retain a lock on the copied executable after its probe exits.
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

describe("default provider availability", () => {
  test.runIf(process.platform === "win32")(
    "keeps Claude's resolved launcher and configured arguments during SDK probes",
    async () => {
      const root = makeTempDir("claude user ");
      const executable = join(root, "claude.cmd");
      writeFileSync(executable, "@echo %1 %2\r\n");
      const result = await probeClaudeLaunchVersion({
        executable,
        cwd: root,
        env: { ...process.env, PATH: root },
        runtimeSettings: { command: { mode: "replace", argv: ["claude", "--verbose"] } },
      });
      expect(result.stdout.trim()).toBe("--verbose --version");
    },
  );

  test.runIf(process.platform === "win32")(
    "detects and reads versions from npm outside the daemon PATH",
    async () => {
      isolatePathTo(makeTempDir("empty-daemon-"));
      const root = makeTempDir("provider user ");
      const bin = join(root, "npm");
      mkdirSync(bin);
      const env = { PATH: root, APPDATA: root, LOCALAPPDATA: root, USERPROFILE: root };
      const options = { logger: createTestLogger(), runtimeSettings: { env } };
      const clients = {
        codex: new CodexAppServerAgentClient(options.logger, options.runtimeSettings),
        claude: new ClaudeAgentClient(options),
        copilot: new CopilotACPAgentClient(options),
        pi: new PiRpcAgentClient(options),
        omp: new OmpAgentClient(options),
      };
      for (const [name, client] of Object.entries(clients)) {
        const version = name === "claude" ? "1.2.3 (Claude Code)" : "1.2.3";
        writeFileSync(join(bin, `${name}.cmd`), `@echo ${version}\r\n`);
        expect(await client.isAvailable(), name).toBe(true);
        expect(
          await client.installation.inspect?.({ signal: new AbortController().signal }),
          name,
        ).toMatchObject({
          status: "installed",
          version: "1.2.3",
        });
      }
      const missingOverride = new CodexAppServerAgentClient(options.logger, {
        env,
        command: { mode: "replace", argv: [join(root, "missing", "codex.exe")] },
      });
      expect(await missingOverride.isAvailable()).toBe(false);
    },
  );

  test("Codex reports unavailable when the default command cannot be resolved", async () => {
    const binDir = makeTempDir("provider-availability-codex-");
    isolatePathTo(binDir);
    const client = new CodexAppServerAgentClient(createTestLogger());

    await expect(client.isAvailable()).resolves.toBe(false);
  });

  test("Codex reports available from a Microsoft Store install path when PATH misses codex", async () => {
    const originalPlatform = process.platform;
    const originalLocalAppData = process.env.LOCALAPPDATA;
    const root = makeTempDir("provider-availability-codex-store-");
    const emptyPathDir = join(root, "empty-path");
    const codexBinDir = join(
      root,
      "Packages",
      "OpenAI.Codex_abc123",
      "LocalCache",
      "Local",
      "OpenAI",
      "Codex",
      "bin",
    );
    const codexExe = join(codexBinDir, "codex.exe");
    mkdirSync(emptyPathDir, { recursive: true });
    mkdirSync(codexBinDir, { recursive: true });
    copyFileSync(process.execPath, codexExe);
    Object.defineProperty(process, "platform", { value: "win32", writable: true });
    isolatePathTo(emptyPathDir);
    process.env.LOCALAPPDATA = root;
    process.env.PATHEXT = ".EXE";

    try {
      const client = new CodexAppServerAgentClient(createTestLogger());

      await expect(findDefaultCodexBinary()).resolves.toBe(codexExe);
      await expect(client.isAvailable()).resolves.toBe(true);
    } finally {
      Object.defineProperty(process, "platform", { value: originalPlatform, writable: true });
      if (originalLocalAppData === undefined) {
        delete process.env.LOCALAPPDATA;
      } else {
        process.env.LOCALAPPDATA = originalLocalAppData;
      }
    }
  });

  test("Claude reports unavailable when the default command cannot be resolved", async () => {
    const binDir = makeTempDir("provider-availability-claude-");
    isolatePathTo(binDir);
    const client = new ClaudeAgentClient({ logger: createTestLogger() });

    await expect(client.isAvailable()).resolves.toBe(false);
  });

  test("OpenCode reports unavailable when the default command cannot be resolved", async () => {
    const binDir = makeTempDir("provider-availability-opencode-");
    isolatePathTo(binDir);
    const client = new OpenCodeAgentClient(createTestLogger());

    await expect(client.isAvailable()).resolves.toBe(false);
  });

  test("AgentManager reports Codex unavailable without throwing", async () => {
    const binDir = makeTempDir("provider-availability-manager-bin-");
    isolatePathTo(binDir);
    const workdir = makeTempDir("provider-availability-manager-work-");
    const storage = new AgentStorage(join(workdir, "agents"), createTestLogger());
    const manager = new AgentManager({
      clients: {
        codex: new CodexAppServerAgentClient(createTestLogger()),
      },
      registry: storage,
      logger: createTestLogger(),
    });

    await expect(manager.listProviderAvailability()).resolves.toEqual([
      {
        provider: "codex",
        available: false,
        error: null,
      },
    ]);
  });

  test("resumeAgentFromPersistence stops before provider spawn when Codex is unavailable", async () => {
    const binDir = makeTempDir("provider-availability-resume-bin-");
    isolatePathTo(binDir);
    const workdir = makeTempDir("provider-availability-resume-work-");
    const storage = new AgentStorage(join(workdir, "agents"), createTestLogger());
    const manager = new AgentManager({
      clients: {
        codex: new CodexAppServerAgentClient(createTestLogger()),
      },
      registry: storage,
      logger: createTestLogger(),
    });

    await expect(
      manager.resumeAgentFromPersistence(
        {
          provider: "codex" as AgentProvider,
          sessionId: "missing-codex-session",
          metadata: {
            provider: "codex",
            cwd: workdir,
          },
        },
        { cwd: workdir },
      ),
    ).rejects.toThrow("Provider 'codex' is not available");
  });
});
