import { createHash, createPublicKey, randomUUID, verify } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { createReadStream, createWriteStream } from "node:fs";
import { copyFile, readFile, stat, writeFile, mkdtemp, readdir, unlink } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { homedir, tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { app } from "electron";
import { isOhMyPaseoDesktop } from "../distribution.js";
import {
  readDaemonInstance,
  isSameDaemonInstance,
  type DaemonInstance,
} from "@getpaseo/server/daemon-control";
import { runExternalCliJsonCommand } from "./cli/external.js";

const releases = "https://github.com/muyouluo/oh-my-paseo/releases/";
const github = releases + "download/";
const api = "https://api.github.com/repos/muyouluo/oh-my-paseo/releases/latest";
const stamp = z.object({
  product: z.literal("Oh My Paseo"),
  revision: z.number().int().positive(),
});
const release = z.object({
  tag_name: z.string(),
  draft: z.literal(false),
  prerelease: z.literal(false),
  assets: z.array(z.object({ name: z.string() })),
});
const agentList = z.array(
  z.object({
    status: z.enum(["idle", "running", "initializing", "error", "closed"]),
    backgroundWork: z
      .object({
        count: z.number().int().nonnegative(),
        runningCount: z.number().int().nonnegative().optional(),
        heartbeatCount: z.number().int().nonnegative().optional(),
      })
      .nullish(),
    waitingOn: z.number().nonnegative().nullish(),
  }),
);

export function busyAgents(payload: unknown): number {
  return agentList.parse(payload).filter((row) => {
    const bg = row.backgroundWork;
    return (
      row.status === "running" ||
      row.status === "initializing" ||
      (bg && (bg.runningCount ?? bg.count) > 0) ||
      (row.status === "idle" && !!row.waitingOn)
    );
  }).length;
}

export function verifySetup(
  revision: number,
  hash: string,
  signature: Buffer,
  modulus: string,
): boolean {
  if (!Number.isSafeInteger(revision) || revision < 1 || !/^[a-f0-9]{64}$/.test(hash)) return false;
  const key = createPublicKey({
    format: "jwk",
    key: { kty: "RSA", n: Buffer.from(modulus, "base64").toString("base64url"), e: "AQAB" },
  });
  return verify("sha256", Buffer.from("Oh My Paseo R" + revision + " " + hash), key, signature);
}

interface Candidate {
  revision: number;
  folder?: string;
}
function name(revision: number) {
  return "Oh-My-Paseo-r" + revision + "-setup.exe";
}
function enabled() {
  return (
    isOhMyPaseoDesktop && process.platform === "win32" && !process.env.PASEO_ELECTRON_USER_DATA_DIR
  );
}
function appFolder() {
  return path.dirname(process.execPath);
}
async function current() {
  return stamp.parse(JSON.parse(await readFile(path.join(appFolder(), "oh-my-paseo.json"), "utf8")))
    .revision;
}
function installRoot() {
  if (!process.env.LOCALAPPDATA) throw new Error("Missing local application directory");
  return path.join(process.env.LOCALAPPDATA, "Programs", "Oh My Paseo");
}

async function findLocal(installed: number): Promise<Candidate | null> {
  const dir = appFolder();
  const root = path.resolve(dir, "../../..");
  const source =
    path.basename(root) === "artifacts"
      ? root
      : (await readFile(path.join(dir, "local-feed.txt"), "utf8").catch(() => "")).trim();
  if (!source || !path.isAbsolute(source) || path.basename(source) !== "artifacts") return null;
  const entries = await readdir(source, { withFileTypes: true }).catch(() => []);
  const revisions = entries
    .filter((e) => e.isDirectory() && !e.isSymbolicLink())
    .map((e) => Number(/^oh-my-paseo-r([1-9]\d*)$/.exec(e.name)?.[1]))
    .filter((r) => Number.isSafeInteger(r) && r > installed)
    .sort((a, b) => b - a);
  for (const revision of revisions) {
    const folder = path.join(source, "oh-my-paseo-r" + revision);
    const file = path.join(folder, name(revision));
    const present = await Promise.all(
      [file, file + ".sig"].map((f) =>
        stat(f)
          .then((s) => s.isFile() && s.size > 0)
          .catch(() => false),
      ),
    );
    if (present.every(Boolean)) return { revision, folder };
  }
  return null;
}

export function remoteRevision(data: unknown) {
  const payload = release.parse(data);
  const n = Number(/^oh-my-paseo-r([1-9]\d*)$/.exec(payload.tag_name)?.[1]);
  if (
    !Number.isSafeInteger(n) ||
    ![name(n), name(n) + ".sig"].every((file) =>
      payload.assets.some((asset) => asset.name === file),
    )
  )
    throw new Error("Missing signed Windows setup");
  return n;
}
async function getCandidate(installed: number): Promise<Candidate | null> {
  const local = await findLocal(installed);
  if (local) return local;
  return checkRemoteUpdate(installed);
}

// The public release page remains available when the anonymous API quota is exhausted.
// Never use a redirect target as the installer URL. stage() verifies the signed bytes.
async function checkReleasePage(installed: number, signal: AbortSignal): Promise<Candidate | null> {
  const head = async (url: string) => {
    const response = await fetch(url, { method: "HEAD", redirect: "manual", signal });
    if (response.status !== 302) throw new Error("Release redirect unavailable");
    return response.headers.get("location") ?? "";
  };
  const location = await head(releases + "latest");
  const prefix = releases + "tag/";
  if (!location.startsWith(prefix)) throw new Error("Unexpected release redirect");
  const tag = location.slice(prefix.length);
  const revision = Number(/^oh-my-paseo-r([1-9]\d*)$/.exec(tag)?.[1]);
  if (!Number.isSafeInteger(revision)) throw new Error("Invalid release tag");
  if (revision <= installed) return null;
  const setup = github + tag + "/" + name(revision);
  const assets = await Promise.all([head(setup), head(setup + ".sig")]);
  if (!assets.every((url) => url.startsWith("https://release-assets.githubusercontent.com/")))
    throw new Error("Missing signed Windows setup");
  return { revision };
}

export async function checkRemoteUpdate(installed: number): Promise<Candidate | null> {
  const signal = AbortSignal.timeout(10000);
  const response = await fetch(api, { signal, redirect: "error" });
  if (
    response.status === 429 ||
    (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")
  ) {
    await response.body?.cancel();
    return checkReleasePage(installed, signal);
  }
  if (!response.ok) throw new Error("Release feed unavailable");
  const payload = await response.json();
  const match = /^oh-my-paseo-r([1-9]\d*)$/.exec(release.parse(payload).tag_name);
  if (match && Number(match[1]) <= installed) return null;
  return { revision: remoteRevision(payload) };
}

async function download(candidate: Candidate, file: string, destination: string, cap: number) {
  if (candidate.folder) {
    const source = path.join(candidate.folder, file);
    if ((await stat(source)).size > cap) throw new Error("Oversized setup file");
    await copyFile(source, destination);
    return;
  }
  const url = github + "oh-my-paseo-r" + candidate.revision + "/" + file;
  const res = await fetch(url, { signal: AbortSignal.timeout(600000) });
  if (!res.ok || !res.body || !res.url.startsWith("https:"))
    throw new Error("Could not download release");
  const body = res.body;
  await pipeline(
    async function* () {
      let length = 0;
      const reader = body.getReader();
      try {
        for (;;) {
          const next = await reader.read();
          if (next.done) break;
          length += next.value.length;
          if (length > cap) throw new Error("Oversized setup file");
          yield next.value;
        }
      } finally {
        await reader.cancel();
      }
    },
    createWriteStream(destination, { flags: "wx" }),
  );
}

async function stage(candidate: Candidate): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), "omp-setup-"));
  const file = name(candidate.revision);
  const exe = path.join(folder, file);
  try {
    await download(candidate, file + ".sig", exe + ".sig", 1024);
    await download(candidate, file, exe, 768 * 1024 * 1024);
    const sha = createHash("sha256");
    for await (const chunk of createReadStream(exe)) sha.update(chunk);
    const key = z
      .object({ modulus: z.string() })
      .parse(
        JSON.parse(await readFile(path.join(process.resourcesPath, "update-key.json"), "utf8")),
      );
    if (
      !verifySetup(candidate.revision, sha.digest("hex"), await readFile(exe + ".sig"), key.modulus)
    )
      throw new Error("Untrusted update");
    return exe;
  } catch (error) {
    await unlink(exe).catch(() => undefined);
    throw error;
  } finally {
    await unlink(exe + ".sig").catch(() => undefined);
  }
}

interface Controls {
  home: () => string;
  managed: () => Promise<boolean>;
  running: () => Promise<boolean>;
  stop: (instance: DaemonInstance) => Promise<void>;
  start: () => Promise<boolean>;
}

type HostKind = "legacy" | "managed" | "external" | "none";
interface Host {
  kind: HostKind;
  instance: DaemonInstance | null;
}
export function classifyImage(file: string, desktopManaged: boolean | undefined): HostKind {
  const base = path.win32.basename(file).toLowerCase();
  if (base === "paseo umbra.exe") return "legacy";
  if (base === "oh my paseo.exe" && desktopManaged) return "managed";
  return "external";
}

async function inspect(controls: Controls): Promise<Host> {
  const home = controls.home();
  const instance = await readDaemonInstance(home);
  if (!instance) return { kind: "none", instance };
  if (
    !(await controls.managed()) ||
    path.resolve(home).toLowerCase() !== path.join(homedir(), ".paseo").toLowerCase() ||
    !/^127\.0\.0\.1:\d+$/.test(instance.listen ?? "")
  )
    return { kind: "external", instance };
  if (!Number.isSafeInteger(instance.pid) || instance.pid <= 1)
    throw new Error("Invalid daemon process");
  const powershell = path.join(
    process.env.SystemRoot ?? "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const { stdout } = await promisify(execFile)(
    powershell,
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "(Get-Process -Id " + instance.pid + " -ErrorAction Stop).Path",
    ],
    { windowsHide: true, timeout: 8000 },
  );
  const image = stdout.trim();
  const kind = classifyImage(image, instance.desktopManaged);
  if (kind === "managed" && image.toLowerCase() !== process.execPath.toLowerCase()) {
    const previous = await readFile(
      path.join(path.dirname(image), "oh-my-paseo.json"),
      "utf8",
    ).catch(() => null);
    if (previous && stamp.parse(JSON.parse(previous)).revision < (await current()))
      return { kind: "legacy", instance };
  }
  return { kind, instance };
}

async function busy(controls: Controls, host: Host) {
  const before = host.instance;
  const now = await readDaemonInstance(controls.home());
  if ((before || now) && (!before || !now || !isSameDaemonInstance(before, now)))
    throw new Error("Local daemon changed");
  if (!now || host.kind === "external") return 0;
  return busyAgents(
    await runExternalCliJsonCommand(["agent", "ls", "--all", "--home", controls.home(), "--json"]),
  );
}
async function launchInstaller(exe: string) {
  const token = randomUUID().replaceAll("-", "");
  const flag = path.join(installRoot(), token);
  const child = spawn(exe, ["--apply", String(process.pid), token], {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });
  let failed = false;
  child.once("error", () => {
    failed = true;
  });
  child.unref();
  for (let i = 0; i < 900; i++) {
    if (failed || child.exitCode !== null) break;
    if (
      await stat(flag + ".ready")
        .then((s) => s.isFile())
        .catch(() => false)
    ) {
      await unlink(flag + ".ready");
      return async (go: boolean) => {
        if (child.exitCode !== null || failed) throw new Error("Installer exited");
        await writeFile(flag + (go ? ".go" : ".cancel"), "", { flag: "wx" });
      };
    }
    await delay(100);
  }
  throw new Error("Installer did not become ready");
}

const setupToken = process.env.OH_MY_PASEO_SETUP_TOKEN;
delete process.env.OH_MY_PASEO_SETUP_TOKEN;
async function confirmDesktopReady(controls: Controls) {
  if (!enabled() || !setupToken || !/^[a-f0-9]{32}$/.test(setupToken)) return;
  if (path.dirname(appFolder()).toLowerCase() !== installRoot().toLowerCase()) return;
  if (await controls.managed()) {
    // Boot already owns startup. Never start a second daemon from the installer.
    const deadline = Date.now() + 65000;
    while (!(await controls.running())) {
      if (Date.now() >= deadline) throw new Error("Local daemon is not ready");
      await delay(1250);
    }
  }
  await writeFile(path.join(appFolder(), setupToken + ".ok"), "");
}

let applying = false;
let offered: Candidate | null = null;
let migration: DaemonInstance | null = null;
async function check(controls: Controls) {
  if (!enabled()) return { kind: "preview" };
  const host = await inspect(controls);
  if (host.kind === "legacy") {
    migration = host.instance;
    return { kind: "migrate", serverId: host.instance?.serverId ?? null };
  }
  offered = await getCandidate(await current());
  return offered ? { kind: "install", revision: offered.revision } : { kind: "current" };
}

async function checkedCandidate(host: Host, revision: unknown) {
  const legacy = revision === 0;
  const candidate = offered;
  if (legacy) {
    if (
      host.kind !== "legacy" ||
      !migration ||
      !host.instance ||
      !isSameDaemonInstance(migration, host.instance)
    )
      throw new Error("No legacy host selected");
  } else if (
    !candidate ||
    candidate.revision !== revision ||
    candidate.revision <= (await current()) ||
    host.kind === "legacy"
  ) {
    throw new Error("Check for updates again");
  }
  return legacy ? null : candidate;
}

async function apply(controls: Controls, revision: unknown) {
  if (!enabled() || applying) throw new Error("Update unavailable");
  applying = true;
  try {
    const host = await inspect(controls);
    const candidate = await checkedCandidate(host, revision);
    const tasks = await busy(controls, host);
    if (tasks) return { kind: "busy", count: tasks };
    const setup = candidate ? await stage(candidate) : null;
    const finish = setup ? await launchInstaller(setup) : null;
    let stopped = false;
    try {
      const count = await busy(controls, host);
      if (count) {
        await finish?.(false);
        return { kind: "busy", count };
      }
      if (host.instance && (host.kind === "managed" || host.kind === "legacy")) {
        await controls.stop(host.instance);
        stopped = true;
      }
      if (finish) {
        await finish(true);
        setImmediate(() => app.quit());
        return { kind: "restarting" };
      }
      if (!(await controls.start())) throw new Error("Could not start the bundled daemon");
      migration = null;
      return { kind: "migrated" };
    } catch (error) {
      await finish?.(false).catch(() => undefined);
      if (stopped) await controls.start().catch(() => false);
      throw error;
    }
  } finally {
    applying = false;
  }
}

export function createForkUpdateHandlers(controls: Controls) {
  return {
    oh_my_paseo_ready: () => confirmDesktopReady(controls),
    oh_my_paseo_check: () => check(controls),
    oh_my_paseo_apply: (args?: Record<string, unknown>) => apply(controls, args?.revision),
  };
}
