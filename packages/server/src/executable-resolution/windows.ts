import { readdir } from "node:fs/promises";
import { extname, isAbsolute, join } from "node:path";

interface WindowsFindExecutableOptions {
  enumeratePathCandidates: (name: string) => Promise<string[]>;
  probeExecutable: (
    executablePath: string,
    timeoutMs: number,
    multiple: boolean,
  ) => Promise<boolean>;
  exists: (path: string) => boolean | Promise<boolean>;
  localAppData?: string;
  appData?: string;
  userProfile?: string;
  fallbackDirs?: readonly string[];
  compareInstallations?: boolean;
  probeTimeoutMs: number;
}

interface WindowsExecutableExistsOptions {
  exists: (path: string) => boolean;
}

function hasPathSeparator(value: string): boolean {
  return value.includes("/") || value.includes("\\");
}

function enumerateLiteralPathCandidates(executablePath: string): string[] {
  if (extname(executablePath)) {
    return [executablePath];
  }
  return [executablePath, `${executablePath}.exe`, `${executablePath}.cmd`];
}

async function enumerateWingetPackageCandidates(
  name: string,
  localAppData: string | undefined,
): Promise<string[]> {
  if (!localAppData || !isAbsolute(localAppData)) {
    return [];
  }

  const wingetPackages = join(localAppData, "Microsoft", "WinGet", "Packages");
  let packageDirs: string[];
  try {
    const entries = await readdir(wingetPackages, { withFileTypes: true });
    packageDirs = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  } catch {
    return [];
  }

  const exeName = name.toLowerCase().endsWith(".exe") ? name : `${name}.exe`;
  return packageDirs.map((packageDir) => join(wingetPackages, packageDir, exeName));
}

// GUI processes can inherit an older PATH. Restrict the extra search to known
// agent launchers so unrelated commands never start resolving in user bins.
const agentCommands = new Set([
  "claude",
  "codex",
  "copilot",
  "opencode",
  "omp",
  "pi",
  "cursor-agent",
  "agy",
  "dsh",
  "hermes",
  "goose",
  "hoplite",
  "muse",
  "fx",
  "kimi",
  "kiro-cli",
  "traecli",
]);

function perUserCandidates(
  command: string,
  local: string | undefined,
  roaming: string | undefined,
  profile: string | undefined,
): string[] {
  const requested = command.toLowerCase();
  const name = requested.replace(/\.(exe|cmd)$/u, "");
  if (!agentCommands.has(name)) return [];
  const candidates: string[] = [];
  function add(root: string | undefined, directory: string, extension: "exe" | "cmd") {
    const file = `${name}.${extension}`;
    if (root && isAbsolute(root) && (requested === name || requested === file)) {
      candidates.push(join(root, directory, file));
    }
  }

  add(local, "Microsoft/WinGet/Links", "exe");
  switch (name) {
    case "agy":
      add(local, "agy/bin", "exe");
      // MSIX redirects writes from a CLI installer launched by Codex.
      add(local, "Packages/OpenAI.Codex_2p2nqsd0c76g0/LocalCache/Local/agy/bin", "exe");
      break;
    case "cursor-agent":
      add(local, "cursor-agent", "cmd");
      add(local, "cursor-agent", "exe");
      break;
    case "omp":
      add(local, "omp", "exe");
      break;
    case "hermes":
      add(local, "hermes/bin", "exe");
      break;
    case "opencode":
      add(profile, ".opencode/bin", "exe");
      break;
  }
  add(profile, ".local/bin", "exe");
  add(roaming, "npm", "cmd");
  return candidates;
}

async function find(input: string, options: WindowsFindExecutableOptions): Promise<string | null> {
  if (hasPathSeparator(input)) {
    return findFirstProbeable(enumerateLiteralPathCandidates(input), options);
  }

  const pathCandidates = await options.enumeratePathCandidates(input);
  // A single PATH result may still be a broken shim in front of a real installation.
  // Only the conditional probe needs to compare all locations before choosing.
  if (!options.compareInstallations) {
    const pathMatch = await findFirstProbeable(pathCandidates, options);
    if (pathMatch) return pathMatch;
  }

  const wingetCandidates = await enumerateWingetPackageCandidates(
    input,
    options.localAppData ?? process.env.LOCALAPPDATA,
  );
  const fallbackCandidates = (options.fallbackDirs ?? []).flatMap((dir) =>
    enumerateLiteralPathCandidates(join(dir, input)),
  );

  const fallback = perUserCandidates(
    input,
    options.localAppData ?? process.env.LOCALAPPDATA,
    options.appData ?? process.env.APPDATA,
    options.userProfile ?? process.env.USERPROFILE,
  );
  return findFirstProbeable(
    [
      ...(options.compareInstallations ? pathCandidates : []),
      ...wingetCandidates,
      ...fallbackCandidates,
      ...fallback,
    ],
    options,
  );
}

async function findFirstProbeable(
  candidates: string[],
  options: WindowsFindExecutableOptions,
): Promise<string | null> {
  const existing = new Map<string, string>();
  for (const candidate of candidates) {
    const key = candidate.toLowerCase();
    if (existing.has(key) || !(await options.exists(candidate))) continue;
    existing.set(key, candidate);
    if (
      !options.compareInstallations &&
      (await options.probeExecutable(candidate, options.probeTimeoutMs, false))
    ) {
      return candidate;
    }
  }
  if (!options.compareInstallations) return null;
  for (const candidate of existing.values()) {
    if (await options.probeExecutable(candidate, options.probeTimeoutMs, existing.size > 1)) {
      return candidate;
    }
  }
  return null;
}

function exists(executablePath: string, options: WindowsExecutableExistsOptions): string | null {
  for (const candidate of enumerateLiteralPathCandidates(executablePath)) {
    if (options.exists(candidate)) {
      return candidate;
    }
  }
  return null;
}

export const windowsExecutableResolution = {
  exists,
  find,
};
