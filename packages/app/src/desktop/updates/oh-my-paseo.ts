import { z } from "zod";
import { revision } from "../../../oh-my-paseo.json";

export const currentRevision = revision;
export function compareHostRevision(host: number | undefined, client = currentRevision) {
  if (host === undefined || !Number.isSafeInteger(host) || host < 1) return "unknown";
  if (host < client) return "older";
  if (host > client) return "newer";
  return "same";
}

export const releasesPage = "https://github.com/muyouluo/oh-my-paseo/releases";
const releaseFeed = "https://api.github.com/repos/muyouluo/oh-my-paseo/releases/latest";

export type UpdateTarget = "web" | "windows" | "android";
export type ForkUpdate =
  | { kind: "current" }
  | { kind: "preview" }
  | { kind: "migrate"; serverId: string | null }
  | { kind: "reload" | "install"; revision: number }
  | { kind: "download"; revision: number; url: string; digest?: string };

const webRelease = z.object({
  product: z.literal("Oh My Paseo"),
  revision: z.number().int().positive(),
});
const githubRelease = z.object({
  tag_name: z.string(),
  draft: z.literal(false),
  prerelease: z.literal(false),
  assets: z.array(z.object({ name: z.string(), digest: z.string().nullable().optional() })),
});

export function readForkUpdate(
  target: UpdateTarget,
  payload: unknown,
  installed = currentRevision,
): ForkUpdate {
  if (target === "web") {
    const web = webRelease.parse(payload);
    return web.revision > installed
      ? { kind: "reload", revision: web.revision }
      : { kind: "current" };
  }
  const release = githubRelease.parse(payload);
  const match = /^oh-my-paseo-r([1-9]\d*)$/.exec(release.tag_name);
  const next = Number(match?.[1]);
  if (!Number.isSafeInteger(next)) throw new Error("Invalid release tag");
  if (next <= installed) return { kind: "current" };
  const name = `Oh-My-Paseo-r${next}-${target === "windows" ? "windows-x64.zip" : "android.apk"}`;
  const asset = release.assets.find((item) => item.name === name);
  if (!asset) throw new Error("Missing build for this device");
  // Never follow an arbitrary URL from release metadata.
  return {
    kind: "download",
    revision: next,
    ...(asset.digest?.match(/^sha256:[0-9a-f]{64}$/) ? { digest: asset.digest.slice(7) } : {}),
    url: `${releasesPage}/download/${release.tag_name}/${name}`,
  };
}

export async function checkForkUpdate(target: UpdateTarget): Promise<ForkUpdate> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const source = target === "web" ? `/oh-my-paseo.json?t=${Date.now()}` : releaseFeed;
    const response = await fetch(source, {
      signal: controller.signal,
      cache: "no-store",
      credentials: "omit",
    });
    if (!response.ok) throw new Error("Release check unavailable");
    return readForkUpdate(target, await response.json());
  } finally {
    clearTimeout(timeout);
  }
}
