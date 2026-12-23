import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const original = "cfdc734f2bf8a4468138ed1ac9d90510ab872b80";
const r22 = "af185583d3bdb769680211a62af4469f4cb6a31f";
const firstUpgrade = "065d94f59e1d684b2290a5cd95860081164ada4e";
const snapshot = new URL("../../docs/upstream-r22.tsv", import.meta.url);

function changed(from, to) {
  const lines = execFileSync(
    "git",
    ["diff", "--no-renames", "--name-status", "-z", from, to, "--"],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ).split("\0");
  const files = new Map();
  for (let i = 0; i < lines.length - 1; i += 2) files.set(lines[i + 1], lines[i]);
  return files;
}

// Classify by the primary review surface, even when a test spans several of them.
export function area(path) {
  if (/^\.github\/|^scripts\/|^patches\/|^package(-lock)?\.json$/.test(path)) return "delivery";
  if (/^(docs\/|public-docs\/|README|CLAUDE)/.test(path)) return "docs";
  if (/^oh-my-paseo\/|^.*OhMyPaseo.*\.cmd$/.test(path)) return "services";
  if (path.startsWith("packages/app/e2e/")) return "browser-tests";
  if (/^packages\/desktop\/|\/desktop\/updates\/|\/modules\/oh-my-paseo/.test(path))
    return "desktop-updates";
  if (/^plugins\/|\/agent\/providers\/|\/usage\/|\/provider-selection\//.test(path))
    return "providers";
  if (/^packages\/(client|protocol|server|cli|relay)\//.test(path)) return "daemon-protocol";
  if (/\/(relay-desk|workbench-icons|i18n|assets)\//.test(path)) return "product-ui";
  if (/^packages\/app\/src\/.*(workspace|sidebar|command-center|panels|tab-)/.test(path))
    return "workspace";
  if (/^packages\/app\/src\/(agent-stream|composer|components|hooks|screens)\//.test(path))
    return "conversation-ui";
  if (path.startsWith("packages/app/src/")) return "client-runtime";
  return "build";
}

export function inventory(from, to, incoming) {
  const rows = ["area\tstatus\tupstream_changed\tpath"];
  const totals = {};
  for (const [path, status] of changed(from, to)) {
    const name = area(path);
    const overlap = incoming?.has(path);
    const counts = (totals[name] ??= { A: 0, M: 0, D: 0, overlap: 0 });
    counts[status]++;
    if (overlap) counts.overlap++;
    const flag = overlap ? "yes" : "no";
    rows.push([name, status, incoming ? flag : "n/a", path].join("\t"));
  }
  return { totals, count: rows.length - 1, tsv: rows.join("\n") + "\n" };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const live = process.argv.includes("--live");
  const { count, totals, tsv } = live
    ? inventory(
        JSON.parse(readFileSync(new URL("./upstream.json", import.meta.url))).commit,
        "HEAD",
        null,
      )
    : inventory(original, r22, changed(original, firstUpgrade));
  console.table(totals);
  console.log(count + " paths");
  if (live) {
    if (process.argv.includes("--paths")) process.stdout.write(tsv);
  } else if (process.argv.includes("--write")) {
    writeFileSync(snapshot, tsv);
  } else if (count !== 663 || readFileSync(snapshot, "utf8").replaceAll("\r\n", "\n") !== tsv) {
    throw new Error("R22 inventory differs from its frozen Git references");
  }
}
