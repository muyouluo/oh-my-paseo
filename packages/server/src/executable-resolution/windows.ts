import { readdirSync } from "node:fs";
import { extname, isAbsolute, join } from "node:path";

interface WindowsFindExecutableOptions {
  enumeratePathCandidates: (name: string) => Promise<string[]>;
  probeExecutable: (
    executablePath: string,
    timeoutMs: number,
    multiple: boolean,
  ) => Promise<boolean>;
  exists: (path: string) => boolean;
  localAppData?: string;
  appData?: string;
  userProfile?: string;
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

function enumerateWingetPackageCandidates(
  name: string,
  localAppData: string | undefined,
): string[] {
  if (!localAppData || !isAbsolute(localAppData)) {
    return [];
  }

  const wingetPackages = join(localAppData, "Microsoft", "WinGet", "Packages");
  let packageDirs: string[];
  try {
    packageDirs = readdirSync(wingetPackages, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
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
  const wingetCandidates = enumerateWingetPackageCandidates(
    input,
    options.localAppData ?? process.env.LOCALAPPDATA,
  );

  const fallback = perUserCandidates(
    input,
    options.localAppData ?? process.env.LOCALAPPDATA,
    options.appData ?? process.env.APPDATA,
    options.userProfile ?? process.env.USERPROFILE,
  );
  return findFirstProbeable([...pathCandidates, ...wingetCandidates, ...fallback], options);
}

async function findFirstProbeable(
  candidates: string[],
  options: WindowsFindExecutableOptions,
): Promise<string | null> {
  const existing = new Map<string, string>();
  for (const candidate of candidates) {
    const key = candidate.toLowerCase();
    if (!existing.has(key) && options.exists(candidate)) existing.set(key, candidate);
  }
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
