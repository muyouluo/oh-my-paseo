// Run only in the dedicated checkout created by windows/install-upstream-watch.ps1.
// The fork's reviewed main builds locally. Incoming upstream code stays in Git objects.
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";

const root = join(process.env.LOCALAPPDATA, "OhMyPaseo", "upstream");
const checkout = join(root, "checkout");
const report = join(root, "reports", new Date().toISOString().replaceAll(":", "-"));
const remote = "https://github.com/muyouluo/oh-my-paseo.git";
const node = process.execPath;
const gitIndex = process.argv.indexOf("--git");
const gitPath = gitIndex < 0 ? "git" : process.argv[gitIndex + 1];
const npm = join(dirname(node), "node_modules/npm/bin/npm-cli.js");
const current = process.argv.includes("--current");
const both =
  process.argv.includes("--both") ||
  new Date().getDay() === 1 ||
  !existsSync(join(root, "latest.json"));
const summary = { started: new Date().toISOString(), report, upstream: {}, visual: "pending" };
mkdirSync(report, { recursive: true });
Object.assign(process.env, {
  PATH: [dirname(node), dirname(gitPath), process.env.PATH].join(delimiter),
  CI: "1",
  LEFTHOOK: "0",
  ELECTRON_SKIP_BINARY_DOWNLOAD: "1",
  ONNXRUNTIME_NODE_INSTALL: "skip",
  EXPO_NO_TELEMETRY: "1",
  EXPO_NO_DOTENV: "1",
  NODE_USE_ENV_PROXY: "1",
  NO_PROXY: "localhost,127.0.0.1,::1",
  GIT_TERMINAL_PROMPT: "0",
  GCM_INTERACTIVE: "never",
  PASEO_HOME: join(root, "home"),
  PASEO_ELECTRON_USER_DATA_DIR: join(root, "profile"),
  APP_VARIANT: "oh-my-paseo",
  EXPO_PUBLIC_OH_MY_PASEO_BUILD: "1",
  EXPO_OFFLINE: "1",
  TZ: "UTC",
});

function execute(program, args, options = {}) {
  const output = options.log ? openSync(join(report, options.log + ".log"), "a") : null;
  try {
    const result = spawnSync(program, args, {
      cwd: options.cwd ?? checkout,
      windowsHide: true,
      encoding: "utf8",
      stdio: output == null ? "pipe" : ["ignore", output, output],
      timeout: 45 * 60 * 1000,
    });
    if (result.error) throw result.error;
    if (options.inspect) return result.status;
    if (result.status !== 0) {
      throw new Error(
        [program, ...args].join(" ") +
          " failed. " +
          (result.stderr || "See " + options.log + ".log"),
      );
    }
    return result.stdout?.trim();
  } finally {
    if (output !== null) closeSync(output);
  }
}

const git = (...args) => execute(gitPath, args);
const run = (args, options) => execute(node, args, { log: "build", ...options });
const readStamp = (name) =>
  existsSync(join(root, name)) ? readFileSync(join(root, name), "utf8").trim() : "";
const stamp = (name, value) => writeFileSync(join(root, name), value);

function prepareFork() {
  if (
    resolve(git("rev-parse", "--show-toplevel")) !== checkout ||
    git("remote", "get-url", "origin") !== remote
  ) {
    throw new Error("Unexpected watch checkout");
  }
  if (git("status", "--porcelain")) throw new Error("Watch checkout has local edits");
  if (!current) {
    git("fetch", "--no-tags", "origin", "refs/heads/main:refs/remotes/origin/main");
    git("switch", "--detach", "refs/remotes/origin/main");
  }
  summary.commit = git("rev-parse", "HEAD");
  run(["scripts/oh-my-paseo/upstream.mjs", "verify"]);
  run(["scripts/oh-my-paseo/inventory.mjs"]);
}

function inspect(channel) {
  const status = run(["scripts/oh-my-paseo/upstream.mjs", channel], {
    log: channel,
    inspect: true,
  });
  if (status === 0) return "clean";
  if (status === 2) return "conflicts";
  return "error";
}

function checkVisuals() {
  const inputs = git("rev-parse", "HEAD:package-lock.json", "HEAD:patches", "HEAD:package.json");
  const install =
    readStamp("dependencies") !== inputs ||
    !existsSync(join(checkout, "node_modules/.bin/playwright.cmd"));
  if (install) {
    stamp("dependencies", "");
    run([npm, "ci", "--include=dev", "--no-audit", "--no-fund", "--prefer-offline"]);
    stamp("dependencies", inputs);
  }
  const app = join(checkout, "packages/app");
  if (
    install ||
    readStamp("built") !== summary.commit ||
    !existsSync(join(app, "dist/index.html"))
  ) {
    stamp("built", "");
    run([npm, "run", "build:server"]);
    run([npm, "run", "build", "--workspace=@getpaseo/expo-two-way-audio"]);
    run([npm, "run", "typecheck"]);
    run([
      "--test",
      "scripts/oh-my-paseo/upstream.test.mjs",
      "scripts/oh-my-paseo/adapters.test.mjs",
    ]);
    run(["node_modules/playwright/cli.js", "install", "--only-shell", "chromium"]);
    run(
      [
        "../../node_modules/expo/bin/cli",
        "export",
        "--platform",
        "web",
        "--max-workers",
        "2",
        "--output-dir",
        "dist",
      ],
      { cwd: app },
    );
    run(["scripts/oh-my-paseo/brand-web.mjs", "packages/app/dist"]);
    stamp("built", summary.commit);
  }
  process.env.PASEO_RELAY_VISUAL = "1";
  process.env.E2E_WEB_DIST_DIR = "packages/app/dist";
  const output = join(report, "visual");
  run(
    [
      npm,
      "run",
      "test:e2e",
      "--workspace=@getpaseo/app",
      "--",
      "e2e/browser/relay-desk.spec.ts",
      "e2e/browser/relay-desk.visual.spec.ts",
      "--workers=1",
      "--retries=0",
      "--trace=retain-on-failure",
      "--update-snapshots=none",
      "--output=" + output,
    ],
    { log: "visual" },
  );
  const result = JSON.parse(readFileSync(join(output, ".last-run.json"), "utf8"));
  if (result.status !== "passed") throw new Error("Playwright did not complete");
  if (git("status", "--porcelain"))
    throw new Error("Visual check changed tracked sources or snapshots");
  summary.visual = "passed";
}

try {
  prepareFork();
  for (const channel of both ? ["stable", "main"] : ["stable"]) {
    summary.upstream[channel] = inspect(channel);
  }
  checkVisuals();
  const statuses = Object.values(summary.upstream);
  if (statuses.includes("error")) process.exitCode = 1;
  else if (statuses.includes("conflicts")) process.exitCode = 2;
} catch (error) {
  summary.error = error.message;
  appendFileSync(join(report, "errors.log"), String(error.stack) + "\n");
  process.exitCode = 1;
} finally {
  summary.finished = new Date().toISOString();
  summary.exitCode = process.exitCode ?? 0;
  const json = JSON.stringify(summary, null, 2) + "\n";
  writeFileSync(join(report, "result.json"), json);
  stamp("latest.json", json);
  console.log(json);
}
