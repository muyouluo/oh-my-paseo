import type { SessionState, WorkspaceDescriptor } from "@/stores/session-store";
import {
  allocateSymbols,
  chooseSymbol,
  isTheme,
  optionsFor,
  storedSymbol,
  type IconTheme,
} from "./catalog";

export type WorkspaceIconSession = Pick<SessionState, "workspaces"> &
  Partial<Pick<SessionState, "projects" | "serverInfo" | "hasHydratedAgents">>;

export interface WorkspaceSymbol {
  name: string;
  theme: IconTheme;
  save: boolean;
}

const empty = new Set<string>();
// Build the sibling index once per workspace snapshot. Rendering N new sidebar rows
// must not scan all N workspaces for each row.
const workspaceBatches = new WeakMap<
  SessionState["workspaces"],
  Map<
    string | null,
    { entries: WorkspaceDescriptor[]; theme?: IconTheme; icons?: Map<string, string> }
  >
>();
function initialWorkspace(
  workspaces: SessionState["workspaces"],
  workspace: WorkspaceDescriptor,
  theme: IconTheme,
) {
  let projects = workspaceBatches.get(workspaces);
  if (!projects) {
    projects = new Map();
    for (const entry of workspaces.values()) {
      const group = projects.get(entry.projectId);
      if (group) group.entries.push(entry);
      else projects.set(entry.projectId, { entries: [entry] });
    }
    workspaceBatches.set(workspaces, projects);
  }
  const group = projects.get(workspace.projectId)!;
  if (!group.icons || group.theme !== theme) {
    // Clients may receive the same workspaces in different orders.
    group.entries.sort((a, b) => {
      if (a.id === b.id) return 0;
      return a.id < b.id ? -1 : 1;
    });
    group.icons = allocateSymbols(group.entries, theme, true);
    group.theme = theme;
  }
  return group.icons.get(workspace.id)!;
}

export function workspaceSymbolSettings(
  session: WorkspaceIconSession | undefined,
  workspaceId: string,
) {
  const workspace = session?.workspaces.get(workspaceId);
  const project = workspace?.projectId ? session?.projects?.get(workspace.projectId) : undefined;
  const appearance = project?.projectAppearance;
  const theme: IconTheme = isTheme(appearance?.theme) ? appearance.theme : "mixed";
  const writable = Boolean(
    appearance && session?.serverInfo?.features?.entityMetadata && session.hasHydratedAgents,
  );
  return { workspace, theme, writable };
}

export function selectWorkspaceSymbol(
  session: WorkspaceIconSession | undefined,
  workspaceId: string,
): WorkspaceSymbol {
  const { workspace, theme, writable } = workspaceSymbolSettings(session, workspaceId);
  const existing = storedSymbol(workspace?.metadata, true);
  return {
    theme,
    save: writable && !existing,
    name:
      existing ??
      (workspace && session
        ? initialWorkspace(session.workspaces, workspace, theme)
        : chooseSymbol(optionsFor(theme), empty, workspaceId)),
  };
}
