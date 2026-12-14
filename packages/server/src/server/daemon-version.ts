import { readFile } from "node:fs/promises";
import { z } from "zod";
import { PackageVersionResolutionError, resolvePackageVersion } from "./package-version.js";

// Read once at startup. Rebuilding must not change a running daemon's identity.
export async function readForkRevision(): Promise<number | undefined> {
  const url = import.meta.url.endsWith("/src/server/daemon-version.ts")
    ? new URL("../../../app/oh-my-paseo.json", import.meta.url)
    : new URL("../oh-my-paseo.json", import.meta.url);
  try {
    return z
      .object({ product: z.literal("Oh My Paseo"), revision: z.number().int().positive() })
      .parse(JSON.parse(await readFile(url, "utf8"))).revision;
  } catch {
    return undefined;
  }
}

const SERVER_PACKAGE_NAME = "@getpaseo/server";

export class DaemonVersionResolutionError extends PackageVersionResolutionError {}

export function resolveDaemonVersion(moduleUrl: string = import.meta.url): string {
  try {
    return resolvePackageVersion({
      moduleUrl,
      packageName: SERVER_PACKAGE_NAME,
    });
  } catch (error) {
    if (error instanceof PackageVersionResolutionError) {
      throw new DaemonVersionResolutionError({
        moduleUrl,
        packageName: SERVER_PACKAGE_NAME,
      });
    }
    throw error;
  }
}
