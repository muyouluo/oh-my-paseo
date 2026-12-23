// Use a short, disposable path for Windows CMake. Never prebuild over a developer's native tree.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../../", import.meta.url));
if (!process.argv[2]) throw new Error("Specify a toolchain directory.");
const tools = resolve(process.argv[2]);
const gitFiles = (...args) =>
  execFileSync("git", ["ls-files", "-z", ...args], {
    cwd: source,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  })
    .split("\0")
    .filter(Boolean);

// Include the working tree, so local GUI edits can be compiled before committing them.
const files = new Set([
  "packages/app/oh-my-paseo.json",
  ...gitFiles("--cached"),
  ...gitFiles(
    "--others",
    "--exclude-standard",
    "--",
    "packages/app/src",
    "packages/app/assets",
    "packages/app/modules",
    "packages/app/plugins",
    "patches",
  ),
]);
const inputs = Array.from(files)
  .filter((file) => {
    if (/(^|\/)(node_modules|\.secrets|\.dev|\.env[^/]*)($|\/)/.test(file)) return false;
    if (/\.(p12|pfx|jks|keystore|dpapi|apk|aab)$/i.test(file)) return false;
    const from = join(source, file);
    return existsSync(from) && lstatSync(from).isFile();
  })
  .sort();

// A dependency, native config or source file set change gets a fresh directory. Reusing a
// previous stage for JS edits preserves native build caches without retaining removed inputs.
const key = createHash("sha256").update(source);
for (const file of inputs) {
  // build.ps1 refreshes the native project for a new revision without reinstalling npm packages.
  if (file === "packages/app/oh-my-paseo.json") continue;
  if (!/\.(md|mdx|test\.tsx?|spec\.tsx?)$/.test(file)) key.update("\0" + file);
  if (
    /(^|\/)(package(-lock)?\.json|app\.config\.[jt]s|native-release-version\.js)$|^patches\/|^packages\/app\/(plugins|modules|assets)\/|^scripts\/postinstall-patches\.mjs$/.test(
      file,
    )
  ) {
    key.update(readFileSync(join(source, file)));
  }
}
const fingerprint = key.digest("hex");
const stage = join(tools, "a" + fingerprint.slice(0, 7));
const marker = join(stage, ".oh-my-paseo-build-id");
if (!existsSync(stage)) {
  mkdirSync(stage, { recursive: true });
  writeFileSync(marker, fingerprint, { flag: "wx" });
} else if (
  lstatSync(stage).isSymbolicLink() ||
  !existsSync(marker) ||
  readFileSync(marker, "utf8") !== fingerprint
) {
  throw new Error("This build path belongs to a different project: " + stage);
}
for (const file of inputs) {
  const src = join(source, file);
  const dest = join(stage, file);
  if (existsSync(dest)) {
    if (!lstatSync(dest).isFile()) throw new Error("Unexpected build entry: " + file);
    if (
      lstatSync(dest).size === lstatSync(src).size &&
      readFileSync(dest).equals(readFileSync(src))
    )
      continue;
  }
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
}
if (!existsSync(join(stage, ".git"))) execFileSync("git", ["init", "--quiet"], { cwd: stage });
process.stdout.write(stage);
