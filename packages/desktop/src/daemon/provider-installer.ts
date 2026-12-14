import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { z } from "zod";

const execute = promisify(execFile);

// Only main-process constants can select an artifact, executable or argument.
// Native downloads are pinned to publisher checksums. npm checks registry integrity
// and never runs package installation scripts. Keep these pins with the Windows build.
const nodeRelease = "node-v24.24.0-win-x64";
const nodeArchive = {
  url: "https://nodejs.org/dist/v24.24.0/" + nodeRelease + ".zip",
  hash: "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc",
};
type Tool = { file: string } & ({ url: string; hash: string } | { pkg: string; entry: string });
const tools = new Map<string, Tool>([
  [
    "antigravity",
    {
      file: "agy.exe",
      url: "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.30-6546581994995712/windows-x64/cli_windows_x64.exe",
      hash: "734b2590ffa9b23b9f8a0e8328d9a74ed0daa9f46e6552c3abdc945827365235e4323d7d4d782c8e748d4653cba4763bef5b29c881c62e7022b2cf5ccee4d31d",
    },
  ],
  [
    "omp",
    {
      file: "omp.exe",
      url: "https://dl.stencil.so/builds/omp/20261213-021933-f8e5b80/omp-windows-x64.exe",
      hash: "691bdc9e554988fdaa74b6337c2f3d7873742452505c7c18a799e71667b3f4a3",
    },
  ],
  [
    "claude",
    {
      file: "claude.exe",
      pkg: "@anthropic-ai/claude-code-win32-x64@2.1.346",
      entry: "@anthropic-ai/claude-code-win32-x64/claude.exe",
    },
  ],
  [
    "opencode",
    {
      file: "opencode.exe",
      pkg: "opencode-windows-x64@1.19.6",
      entry: "opencode-windows-x64/bin/opencode.exe",
    },
  ],
  [
    "copilot",
    {
      file: "copilot.exe",
      pkg: "@github/copilot-win32-x64@1.0.125",
      entry: "@github/copilot-win32-x64/copilot.exe",
    },
  ],
  [
    "codex",
    { file: "codex.cmd", pkg: "@openai/codex@0.177.4", entry: "@openai/codex/bin/codex.js" },
  ],
  [
    "pi",
    {
      file: "pi.cmd",
      pkg: "@earendil-works/pi-coding-agent@1.10.0",
      entry: "@earendil-works/pi-coding-agent/dist/bundle/cli.js",
    },
  ],
  [
    "deepseek-harness",
    { file: "dsh.cmd", pkg: "@deepseek-ai/dsh@0.3.0-rc.1", entry: "@deepseek-ai/dsh/lib/bin.js" },
  ],
]);

function rootFor(home: string) {
  return path.join(home, "tools", "agents");
}

// Include future directories from daemon startup so installing requires no restart.
// Expose only the tool's bin directory, never the private node or npm runtime.
export function providerEnvironment(base: NodeJS.ProcessEnv, home: string): NodeJS.ProcessEnv {
  const key = Object.keys(base).find((name) => name.toLowerCase() === "path") ?? "PATH";
  const bins = Array.from(tools.keys(), (id) => path.join(rootFor(home), id, "bin"));
  return { ...base, [key]: [base[key], ...bins].filter(Boolean).join(";") };
}

class InstallFailure extends Error {
  readonly reason: string;
  constructor(reason: "download" | "integrity" | "package" | "verification") {
    super(reason);
    this.reason = reason;
  }
}

export async function downloadVerified(url: string, file: string, hash: string) {
  const digest = createHash(hash.length === 128 ? "sha512" : "sha256");
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(600_000) });
    if (!response.ok || !response.body) throw new Error("download");
    const reader = response.body.getReader();
    await pipeline(
      async function* () {
        let length = 0;
        try {
          for (;;) {
            const chunk = await reader.read();
            if (chunk.done) break;
            length += chunk.value.length;
            if (length > 512 * 1024 * 1024) throw new Error("size");
            digest.update(chunk.value);
            yield chunk.value;
          }
        } finally {
          await reader.cancel();
        }
      },
      createWriteStream(file, { flags: "wx" }),
    );
  } catch {
    throw new InstallFailure("download");
  }
  if (digest.digest("hex") !== hash) throw new InstallFailure("integrity");
}

// Publish only a completely verified directory on the same volume. No overwrite.
export async function stageDirectory(target: string, prepare: (dir: string) => Promise<void>) {
  const parent = path.dirname(target);
  await mkdir(parent, { recursive: true });
  const temp = await mkdtemp(path.join(parent, ".prepare-"));
  try {
    await prepare(temp);
    if (existsSync(target)) throw new Error("Already installed");
    // On Windows the version probe and antivirus may briefly keep a handle open.
    for (let attempt = 0; ; attempt++) {
      try {
        await rename(temp, target);
        break;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (attempt >= 8 || (code !== "EPERM" && code !== "EBUSY") || existsSync(target))
          throw error;
        await delay(120 * (attempt + 1));
      }
    }
  } finally {
    if (path.dirname(temp) === parent && path.basename(temp).startsWith(".prepare-")) {
      await rm(temp, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}

function childOptions(cwd: string) {
  const env: NodeJS.ProcessEnv = {};
  for (const key of [
    "SystemRoot",
    "SystemDrive",
    "TEMP",
    "TMP",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "ProgramFiles",
    "COMSPEC",
    "PATHEXT",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "NO_PROXY",
  ]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  env.PATH = path.join(env.SystemRoot ?? "C:\\Windows", "System32");
  return { cwd, env, windowsHide: true, timeout: 600_000, maxBuffer: 1024 * 1024 };
}

const runtimes = new Map<string, Promise<void>>();
async function ensureNode(root: string) {
  const target = path.join(root, nodeRelease);
  if (!existsSync(path.join(target, "node.exe"))) {
    let task = runtimes.get(target);
    if (!task) {
      task = stageDirectory(target, async (stage) => {
        const zip = path.join(stage, "node.zip");
        await downloadVerified(nodeArchive.url, zip, nodeArchive.hash);
        const options = childOptions(stage);
        await execute(
          path.join(options.env.PATH!, "tar.exe"),
          ["-xf", zip, "--strip-components", "1"],
          options,
        );
        await rm(zip);
        await execute(path.join(stage, "node.exe"), ["--version"], options);
      }).finally(() => runtimes.delete(target));
      runtimes.set(target, task);
    }
    await task;
  }
  return target;
}

async function verify(executable: string, args: string[], cwd: string) {
  try {
    const output = await execute(executable, [...args, "--version"], {
      ...childOptions(cwd),
      timeout: 30_000,
    });
    if (!/\d+\.\d+/.test(output.stdout + output.stderr)) throw new Error("version");
  } catch {
    throw new InstallFailure("verification");
  }
}

async function installPackage(
  stage: string,
  tool: Tool & { pkg: string; entry: string },
  bin: string,
) {
  const runtime = await ensureNode(path.dirname(stage));
  const node = path.join(runtime, "node.exe");
  const npm = path.join(runtime, "node_modules", "npm", "bin", "npm-cli.js");
  const empty = path.join(stage, "empty.npmrc");
  await writeFile(empty, "");
  try {
    await execute(
      node,
      [
        npm,
        "install",
        "--global",
        "--prefix",
        stage,
        "--ignore-scripts",
        "--no-bin-links",
        "--no-audit",
        "--no-fund",
        "--no-update-notifier",
        "--registry=https://registry.npmjs.org/",
        "--userconfig",
        empty,
        "--globalconfig",
        path.join(stage, "global.npmrc"),
        "--cache",
        path.join(stage, "cache"),
        tool.pkg,
      ],
      childOptions(stage),
    );
  } catch {
    throw new InstallFailure("package");
  }
  await rm(path.join(stage, "cache"), { recursive: true, force: true });
  await rm(empty);
  const entry = path.join(stage, "node_modules", tool.entry);
  if (tool.file.endsWith(".exe")) {
    await rename(entry, bin);
    await verify(bin, [], stage);
  } else {
    await verify(node, [entry], stage);
    // Both paths are relative to this fixed shim. No shell input from the renderer.
    const js = path.win32.join("..", "node_modules", tool.entry);
    const exe = path.win32.join("..", "..", nodeRelease, "node.exe");
    await writeFile(bin, '@"%~dp0' + exe + '" "%~dp0' + js + '" %*\r\n', "ascii");
  }
}

export async function installProviderTool(home: string, provider: string) {
  const tool = tools.get(provider);
  if (!tool) throw new Error("Unknown provider");
  const target = path.join(rootFor(home), provider);
  if (existsSync(path.join(target, "bin", tool.file))) return;
  await stageDirectory(target, async (stage) => {
    const bin = path.join(stage, "bin", tool.file);
    await mkdir(path.dirname(bin));
    if ("url" in tool) {
      await downloadVerified(tool.url, bin, tool.hash);
      await verify(bin, [], stage);
    } else {
      await installPackage(stage, tool, bin);
    }
  });
}

const request = z.object({ serverId: z.string().trim().min(1), provider: z.string() }).strict();
interface Status {
  home: string;
  status: string;
  desktopManaged: boolean;
  serverId: string;
}
export function createProviderInstaller(controls: {
  enabled: boolean;
  status: () => Promise<Status>;
  install?: typeof installProviderTool;
}) {
  const pending = new Map<string, Promise<void>>();
  async function local(serverId: string) {
    if (!controls.enabled) return null;
    const status = await controls.status();
    return status.status === "running" && status.desktopManaged && status.serverId === serverId
      ? status.home
      : null;
  }
  return {
    async oh_my_paseo_provider_installers(args?: Record<string, unknown>) {
      const home =
        typeof args?.serverId === "string" && args.serverId && (await local(args.serverId));
      if (!home) return [];
      return Array.from(tools, ([provider, tool]) => {
        const file = path.join(rootFor(home), provider, "bin", tool.file);
        return {
          provider,
          command: existsSync(file)
            ? "& '" +
              file.replaceAll("'", "''") +
              "'" +
              (provider === "antigravity" ? " login" : "")
            : null,
        };
      });
    },
    async oh_my_paseo_install_provider(args?: Record<string, unknown>) {
      const input = request.safeParse(args);
      if (!input.success || !tools.has(input.data.provider)) return { error: "unavailable" };
      const { serverId, provider } = input.data;
      const home = await local(serverId);
      if (!home) return { error: "unavailable" };
      const key = path.join(home, provider);
      try {
        let task = pending.get(key);
        if (!task) {
          task = (controls.install ?? installProviderTool)(home, provider).finally(() =>
            pending.delete(key),
          );
          pending.set(key, task);
        }
        await task;
        return { error: null };
      } catch (error) {
        return { error: error instanceof InstallFailure ? error.reason : "failed" };
      }
    },
  };
}
