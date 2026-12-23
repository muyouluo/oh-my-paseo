import { win32 } from "node:path";
import {
  claudeQuery as query,
  probeClaudeLaunchVersion as probe,
  type ClaudeQueryContext,
  type ClaudeLaunchVersionProbe,
  type ClaudeQueryInput,
} from "../server/agent/providers/claude/query.js";

// Pass through the host's launch types as new session fields arrive.
export type * from "../server/agent/providers/claude/query.js";

// On Windows a replacement can name the same CLI plus flags. Preserve the
// resolved launcher for both the version check and the session, never for a wrapper.
export function withLauncher<T extends Pick<ClaudeQueryContext, "runtimeSettings">>(
  context: T,
  executable: string | undefined,
  platform: NodeJS.Platform = process.platform,
): T {
  const command = context.runtimeSettings?.command;
  if (
    platform !== "win32" ||
    !executable ||
    !win32.isAbsolute(executable) ||
    command?.mode !== "replace"
  ) {
    return context;
  }
  const [name, ...args] = command.argv;
  const resolved = win32.basename(executable).toLowerCase();
  if (
    resolved !== name.toLowerCase() &&
    resolved.replace(/\.(exe|cmd|bat)$/u, "") !== name.toLowerCase()
  ) {
    return context;
  }
  return {
    ...context,
    runtimeSettings: {
      ...context.runtimeSettings,
      command: { ...command, argv: [executable, ...args] },
    },
  };
}

export function probeClaudeLaunchVersion(launch: ClaudeLaunchVersionProbe) {
  return probe(withLauncher(launch, launch.executable));
}

export function claudeQuery(input: ClaudeQueryInput, context: ClaudeQueryContext) {
  return query(input, withLauncher(context, input.options.pathToClaudeCodeExecutable));
}
