import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type { ProviderLaunch } from "@getpaseo/plugin/server/provider";

async function hasAcpOverride(file: string): Promise<boolean> {
  try {
    // A --patch overlay replaces the entire ACP config. Leave custom routes alone.
    const text = await readFile(file, "utf8");
    return /(?:^|[\s{,])["']?id["']?\s*:\s*["']?acp["']?(?=\s|[,}\]]|$)/m.test(text);
  } catch (error) {
    return !(error instanceof Error && "code" in error && error.code === "ENOENT");
  }
}

export async function withImageProfile(
  launch: ProviderLaunch,
  directory: string,
): Promise<ProviderLaunch> {
  const { args, command, env } = launch;
  if (
    !/^dsh(?:\.cmd|\.exe)?$/i.test(path.basename(command)) ||
    args.length !== 2 ||
    args[0] !== "--profile" ||
    args[1] !== "acp"
  )
    return launch;

  const home = env.DSH_HOME?.trim() || path.join(homedir(), ".dsh");
  if (
    !path.isAbsolute(home) ||
    (await hasAcpOverride(path.join(home, "profiles", "acp", "cordis.patch.yml"))) ||
    (await hasAcpOverride(path.join(home, "cordis.patch.yml")))
  )
    return launch;

  // dsh freezes image admission at initialize, before Paseo selects the session model.
  // Its bundled deepseek-v4-flash alias is absent from the local vision catalog.
  return {
    ...launch,
    args: [...args, "--patch", path.join(directory, "server", "acp-images.yml")],
  };
}
