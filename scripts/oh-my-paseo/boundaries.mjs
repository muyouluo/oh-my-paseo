import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const pin = JSON.parse(readFileSync(new URL("./upstream.json", import.meta.url)));
const manifest = new URL("./base-edits.txt", import.meta.url);
function git(args, cwd = root) {
  return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
}

function pinnedTree() {
  if (!/^[a-f0-9]{40}$/.test(pin.commit)) throw new Error("Invalid upstream commit");
  const args = ["ls-tree", "-rz", pin.commit];
  if (git(["rev-parse", "--is-shallow-repository"]).trim() !== "true") return git(args);
  // Actions normally has only the tip. Read tree metadata in a disposable bare
  // repository. Never import upstream workflows or execute candidate sources.
  const dir = mkdtempSync(join(tmpdir(), "omp-paseo-tree-"));
  try {
    git(["init", "--quiet", "--bare"], dir);
    git(
      [
        "fetch",
        "--quiet",
        "--no-tags",
        "--depth=1",
        "--filter=blob:none",
        "https://github.com/getpaseo/paseo.git",
        pin.commit,
      ],
      dir,
    );
    return git(args, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Compare paths, modes and object IDs. A rename includes a deletion and must
// still be reviewed. Files added by the fork are outside this boundary.
export function baseEdits(upstream, index, dirty = []) {
  const staged = new Map();
  for (const record of index.split("\0").filter(Boolean)) {
    const tab = record.indexOf("\t");
    const [mode, id, stage] = record.slice(0, tab).split(" ");
    if (stage !== "0") throw new Error("Unmerged path " + record.slice(tab + 1));
    staged.set(record.slice(tab + 1), mode + " " + id);
  }
  const touched = new Set(dirty);
  const edits = [];
  for (const record of upstream.split("\0").filter(Boolean)) {
    const tab = record.indexOf("\t");
    const path = record.slice(tab + 1);
    const [mode, , id] = record.slice(0, tab).split(" ");
    if (!staged.has(path)) edits.push("D\t" + path);
    else if (staged.get(path) !== mode + " " + id || touched.has(path)) edits.push("M\t" + path);
  }
  return edits.sort();
}

export function protectUpstream(edits) {
  const blocked = edits.filter((entry) =>
    /^(?:packages\/|plugins\/|public-docs\/|package(?:-lock)?\.json$)/.test(entry.split("\t")[1]),
  );
  if (blocked.length)
    throw new Error("Upstream product files must stay intact:\n" + blocked.join("\n"));
}

export function verifyBoundaries() {
  const edits = baseEdits(
    pinnedTree(),
    git(["ls-files", "--stage", "-z"]),
    git(["diff", "--name-only", "-z", "--no-ext-diff"]).split("\0"),
  );
  protectUpstream(edits);
  const allowed = readFileSync(manifest, "utf8").trim().split(/\r?\n/);
  const expected = new Set(allowed);
  const actual = new Set(edits);
  const added = edits.filter((entry) => !expected.has(entry));
  const removed = allowed.filter((entry) => !actual.has(entry));
  if (added.length || removed.length || allowed.length !== expected.size) {
    throw new Error(
      [
        "Paseo base edits changed. Prefer a plugin or adapter. Review scripts/oh-my-paseo/base-edits.txt.",
        ...added.map((entry) => "+ " + entry),
        ...removed.map((entry) => "- " + entry),
      ].join("\n"),
    );
  }
  return edits.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log("Reviewed Paseo base edits: " + verifyBoundaries());
}
