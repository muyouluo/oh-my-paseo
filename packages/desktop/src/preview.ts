import { readdir, readFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";

// Both copies of Preview.cmd resolve to the same executable. Keep state across
// rebuilds at that path while giving every other portable copy its own home.
export function preparePreview(env: NodeJS.ProcessEnv, executable: string): string | null {
  if (env.OH_MY_PASEO_PREVIEW !== "1") return null;
  delete env.OH_MY_PASEO_PREVIEW;
  const local = env.LOCALAPPDATA;
  if (!local || !path.isAbsolute(local)) throw new Error("Missing local preview data directory");
  const canonicalPath = realpathSync.native(executable).toLowerCase();
  const id = createHash("sha256").update(canonicalPath).digest("hex").slice(0, 16);
  const root = path.join(local, "Oh My Paseo", "Previews", id);

  // A shell opened in a daily session can carry that session's host and credentials.
  for (const key of Object.keys(env)) {
    if (key.toUpperCase().startsWith("PASEO_")) delete env[key];
  }
  env.PASEO_HOME = path.join(root, "daemon");
  env.PASEO_ELECTRON_USER_DATA_DIR = path.join(root, "desktop");
  mkdirSync(env.PASEO_HOME, { recursive: true });
  mkdirSync(env.PASEO_ELECTRON_USER_DATA_DIR, { recursive: true });
  return id;
}

// Run after Electron grants the profile lock. A managed launch strips listen
// and relay environment variables, so these defaults must live in this home.
export function ensurePreviewConfig(home: string): void {
  const file = path.join(home, "config.json");
  const listen = "127.0.0.1:0";
  if (!existsSync(file)) {
    // Avoid a fresh speech model download for every temporary portable copy.
    const config = {
      daemon: { listen, relay: { enabled: false } },
      features: { dictation: { enabled: false }, voiceMode: { enabled: false } },
    };
    writeFileSync(file, JSON.stringify(config, null, 2) + "\n", { flag: "wx" });
    return;
  }
  const config = JSON.parse(readFileSync(file, "utf8"));
  if (config?.daemon?.listen !== listen || config?.daemon?.relay?.enabled !== false) {
    throw new Error(`Unexpected preview network configuration in ${file}`);
  }
}

// A checkout can hold several builds side by side. Only look next to a local
// versioned artifact, not next to an arbitrary extracted/downloaded app.
export async function latestPortableBuild(
  executable: string,
): Promise<{ revision: number; script: string } | null> {
  const portable = path.dirname(executable);
  const edition = path.dirname(path.dirname(portable));
  const root = path.dirname(edition);
  const current = /^oh-my-paseo-r([1-9]\d*)$/.exec(path.basename(edition));
  if (
    !current ||
    path.basename(root) !== "artifacts" ||
    path.join(edition, "windows", "win-unpacked") !== portable
  )
    return null;
  try {
    const revisions = (await readdir(root, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
      .map((entry) => Number(/^oh-my-paseo-r([1-9]\d*)$/.exec(entry.name)?.[1]))
      .filter((revision) => Number.isSafeInteger(revision) && revision > Number(current[1]))
      .sort((a, b) => b - a);
    for (const revision of revisions) {
      const dir = path.join(root, "oh-my-paseo-r" + revision, "windows", "win-unpacked");
      try {
        const info = JSON.parse(await readFile(path.join(dir, "oh-my-paseo.json"), "utf8"));
        if (info.product !== "Oh My Paseo" || info.revision !== revision) continue;
        const script = path.join(dir, "UseThisVersion.cmd");
        const archive = path.join(dir, "resources", "app.asar");
        // Electron presents a valid ASAR as a directory. Verify its inner manifest
        // there, while plain Node sees the compressed file.
        const bundle = await stat(archive);
        const files = await Promise.all([
          stat(script),
          stat(path.join(dir, "Oh My Paseo.exe")),
          bundle.isDirectory() ? stat(path.join(archive, "package.json")) : bundle,
        ]);
        if (files.every((file) => file.isFile() && file.size > 0)) return { revision, script };
      } catch {
        // Android-only and unfinished builds are not desktop updates.
      }
    }
  } catch {
    return null;
  }
  return null;
}
