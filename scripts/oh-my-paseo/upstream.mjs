import { spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { area } from "./inventory.mjs";
import { verifyAdapters } from "./adapters.mjs";
import { verifyBoundaries } from "./boundaries.mjs";

const pin = JSON.parse(readFileSync(new URL("./upstream.json", import.meta.url)));
const repository = "getpaseo/paseo";
const stable = /^v\d+\.\d+\.\d+$/;
const identity = ["-c", "user.name=Integration test", "-c", "user.email=test@example.invalid"];

function git(args, { env = {}, statuses = [0] } = {}) {
  const result = spawnSync("git", args, {
    encoding: "utf8",
    env: { ...process.env, ...env },
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (!statuses.includes(result.status))
    throw new Error(result.stderr || result.stdout || "git failed");
  return { status: result.status, text: result.stdout.trimEnd() };
}

const rev = (ref) => git(["rev-parse", "--verify", ref + "^{commit}"]).text;
const paths = (text) => text.split("\0").filter(Boolean);
const ancestor = (before, after) =>
  git(["merge-base", "--is-ancestor", before, after], { statuses: [0, 1] }).status === 0;
const commit = (tree, parent) =>
  git([...identity, "commit-tree", tree, "-p", parent, "-m", "Disposable upstream rehearsal"]).text;

// Treat upstream workflow changes as review-only. Build a temporary tree where their
// contents match the common ancestor, leaving the real index and checkout untouched.
function withoutWorkflows(base, incoming) {
  const dir = mkdtempSync(join(tmpdir(), "omp-trial-"));
  const options = { env: { GIT_INDEX_FILE: join(dir, "index") } };
  try {
    git(["read-tree", incoming], options);
    git(["restore", "--staged", "--source=" + base, "--", ".github/workflows"], options);
    return commit(git(["write-tree"], options).text, incoming);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function preview(ref) {
  const head = rev("HEAD");
  const incoming = rev(ref);
  const base = git(["merge-base", head, incoming]).text;
  const changed = paths(git(["diff", "--name-only", "--no-renames", "-z", base, incoming]).text);
  const workflows = changed.filter((file) => file.startsWith(".github/workflows/"));
  const candidate = workflows.length ? withoutWorkflows(base, incoming) : incoming;
  const result = git(
    ["merge-tree", "--write-tree", "--name-only", "--no-messages", "-z", head, candidate],
    { statuses: [0, 1] },
  );
  const [tree, ...conflicts] = paths(result.text);
  if (result.status && !conflicts.length) throw new Error("Merge failed without conflict details");
  if (!result.status) git(["diff", "--exit-code", head, tree, "--", ".github/workflows"]);
  return {
    incoming,
    base,
    tree,
    current: base === incoming,
    changed: changed.length,
    workflows,
    conflicts,
  };
}

async function upstream(channel) {
  if (channel === "main") return "main";
  if (channel !== "stable") throw new Error("Expected stable or main");
  const response = await fetch("https://api.github.com/repos/" + repository + "/releases/latest", {
    headers: { "User-Agent": "oh-my-paseo-upstream-check" },
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error("GitHub releases returned " + response.status);
  const release = await response.json();
  if (release.draft || release.prerelease || !stable.test(release.tag_name))
    throw new Error("Invalid stable release");
  return release.tag_name;
}

export function verifyBase() {
  if (
    !stable.test(pin.tag) ||
    !/^[0-9a-f]{40}$/.test(pin.commit) ||
    !ancestor(pin.commit, "HEAD")
  ) {
    throw new Error("The pinned Paseo commit must be an ancestor of HEAD");
  }
  for (const file of [
    "package.json",
    "packages/app/package.json",
    "packages/server/package.json",
    "packages/cli/package.json",
    "packages/desktop/package.json",
  ]) {
    if ("v" + JSON.parse(readFileSync(file)).version !== pin.tag)
      throw new Error(file + " does not match " + pin.tag);
  }
}

function report(label, plan) {
  let status = plan.current ? "Already integrated." : "Clean trial merge.";
  if (plan.conflicts.length) status = "Resolve conflicts before testing.";
  const lines = [
    "## Paseo " + label + " · " + plan.incoming,
    "Pinned " + pin.tag + " · merge base " + plan.base,
    plan.changed +
      " changed paths, " +
      plan.workflows.length +
      " workflows excluded, " +
      plan.conflicts.length +
      " conflicts.",
    status,
  ];
  for (const file of [...plan.conflicts, ...plan.workflows]) {
    lines.push("- " + area(file) + " · " + JSON.stringify(file).replace(/[<>\x60]/g, "_"));
  }
  console.log(lines.join("\n"));
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
}

async function run() {
  const [channel = "verify", option] = process.argv.slice(2);
  verifyBase();
  if (channel === "verify") {
    verifyBoundaries();
    verifyAdapters();
    return;
  }
  const label = await upstream(channel);
  const ref = label === "main" ? "refs/heads/main" : "refs/tags/" + label;
  git([
    "fetch",
    "--no-tags",
    "--no-recurse-submodules",
    "https://github.com/" + repository + ".git",
    ref,
  ]);
  const plan = preview("FETCH_HEAD");
  report(label, plan);
  if (label === pin.tag && plan.incoming !== pin.commit) throw new Error("Pinned tag moved");
  if (plan.conflicts.length) {
    process.exitCode = 2;
    return;
  }
  const count = verifyAdapters((file) => git(["show", plan.tree + ":" + file]).text);
  console.log("Verified " + count + " client bindings and desktop imports in the trial tree.");
  if (option === "--prepare" && !plan.current) {
    if (
      process.env.GITHUB_ACTIONS !== "true" ||
      process.env.GITHUB_REPOSITORY !== "muyouluo/oh-my-paseo" ||
      !process.env.GITHUB_OUTPUT ||
      git(["status", "--porcelain"]).text
    ) {
      throw new Error("Trial checkout requires a clean, disposable fork runner");
    }
    git(["switch", "--detach", commit(plan.tree, rev("HEAD"))]);
    appendFileSync(process.env.GITHUB_OUTPUT, "trial=true\n");
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await run();
