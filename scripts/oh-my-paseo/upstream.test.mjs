import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { preview } from "./upstream.mjs";
import { inventory } from "./inventory.mjs";

function fixture(t) {
  const original = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), "omp-upstream-test-"));
  process.chdir(dir);
  t.after(() => {
    process.chdir(original);
    rmSync(dir, { recursive: true, force: true });
  });
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Fixture");
  git("config", "user.email", "fixture@example.invalid");
  git("config", "commit.gpgsign", "false");
  git("config", "core.autocrlf", "false");
  mkdirSync(".github/workflows", { recursive: true });
  function commit(files) {
    for (const [name, contents] of Object.entries(files)) writeFileSync(name, contents + "\n");
    git("add", ".");
    git("commit", "-qm", "Fixture change");
    return git("rev-parse", "HEAD");
  }
  const base = commit({ "shared.txt": "base", ".github/workflows/ci.yml": "base" });
  git("branch", "incoming");
  const fork = commit({ "shared.txt": "fork", ".github/workflows/ci.yml": "fork" });
  return { git, base, fork, commit };
}

test("trial excludes upstream deploy jobs, keeps the fork and leaves local edits alone", (t) => {
  const { git, base, fork, commit } = fixture(t);
  git("switch", "-q", "incoming");
  commit({
    ".github/workflows/deploy.yml": "publish",
    ".github/workflows/ci.yml": "original",
    "new.txt": "new",
  });
  git("switch", "-q", "main");
  writeFileSync("shared.txt", "local edits\n");
  const before = git("diff");
  const result = preview("incoming");
  assert.equal(result.base, base);
  assert.equal(result.current, false);
  assert.equal(result.workflows.length, 2);
  assert.deepEqual(result.conflicts, []);
  assert.equal(git("diff", "--name-only", fork, result.tree), "new.txt");
  assert.equal(git("diff"), before);
  assert.equal(git("diff", "--cached"), "");
  assert.equal(git("rev-parse", "HEAD"), fork);
  assert.equal(preview(base).current, true);
  assert.equal(inventory(base, fork, new Set(["shared.txt"])).count, 2);
});

test("real product conflicts block the trial and identify the affected path", (t) => {
  const { git, commit } = fixture(t);
  git("switch", "-q", "incoming");
  commit({ "shared.txt": "upstream" });
  git("switch", "-q", "main");
  assert.deepEqual(preview("incoming").conflicts, ["shared.txt"]);
  assert.equal(git("status", "--porcelain"), "");
  assert.throws(() => preview("missing-reference"));
});
