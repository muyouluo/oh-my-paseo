import { useEffect } from "react";
import { useShallow } from "zustand/react/shallow";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore, type Agent, type SessionState } from "@/stores/session-store";
import { workspaceAutoOpenAgentIds } from "@/workspace-tabs/agent-visibility";
import { useAppSettings } from "@/hooks/use-settings";
import { useProviderIcon } from "@/components/provider-icons";
import { DensityIcon } from "@/components/ui/density-icon";
import {
  allocateSymbols,
  assignedKey,
  chooseSymbol,
  isTheme,
  optionsFor,
  storedSymbol,
  type IconTheme,
} from "./catalog";
import { SymbolArt, WorkspaceArt } from "./art";

export interface Identity {
  serverId: string;
  workspaceId: string;
  agentId?: string;
}
const batches = new WeakMap<Map<string, Agent>, Map<string, Map<string, string>>>();
const saving = new Set<string>();
const empty = new Set<string>();
function initialChat(
  session: SessionState,
  workspaceId: string,
  agentId: string,
  theme: IconTheme,
) {
  let index = batches.get(session.agents);
  if (!index) {
    index = new Map();
    batches.set(session.agents, index);
  }
  const key = workspaceId + ":" + theme;
  let assigned = index.get(key);
  if (!assigned) {
    const siblings = workspaceAutoOpenAgentIds(session, workspaceId).flatMap((id) => {
      const a = session.agents.get(id);
      return a ? [a] : [];
    });
    assigned = allocateSymbols(siblings, theme);
    index.set(key, assigned);
  }
  return assigned.get(agentId) ?? chooseSymbol(optionsFor(theme), empty, agentId);
}
function selectIdentity(session: SessionState | undefined, workspaceId: string, agentId?: string) {
  const workspace = session?.workspaces.get(workspaceId);
  const project = workspace ? session?.projects.get(workspace.projectId) : undefined;
  const appearance = project?.projectAppearance;
  const theme = isTheme(appearance?.theme) ? appearance.theme : "mixed";
  const writable = Boolean(
    appearance && session?.serverInfo?.features?.entityMetadata && session.hasHydratedAgents,
  );
  if (!agentId) {
    const existing = storedSymbol(workspace?.metadata, true);
    return {
      theme,
      save: writable && !existing,
      name: existing ?? chooseSymbol(optionsFor(theme, true), empty, workspaceId),
    };
  }
  return chatIdentity(session, workspaceId, agentId, theme, writable);
}
function chatIdentity(
  session: SessionState | undefined,
  workspaceId: string,
  agentId: string,
  theme: IconTheme,
  writable: boolean,
) {
  const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
  const existing = storedSymbol(agent?.metadata);
  const name =
    existing ??
    (session
      ? initialChat(session, workspaceId, agentId, theme)
      : chooseSymbol(optionsFor(theme), empty, agentId));
  return { theme, save: Boolean(writable && !existing && agent && !agent.archivedAt), name };
}
export function useIdentity({ serverId, workspaceId, agentId }: Identity) {
  const client = useHostRuntimeClient(serverId);
  const online = useHostRuntimeIsConnected(serverId);
  const { name, theme, save } = useSessionStore(
    useShallow((state) => selectIdentity(state.sessions[serverId], workspaceId, agentId)),
  );
  useEffect(() => {
    if (!client || !save || !online) return;
    // A delayed initial assignment must never overwrite a manual edit on another device.
    const key = JSON.stringify([serverId, workspaceId, agentId]);
    if (saving.has(key)) return;
    saving.add(key);
    const patch = { [assignedKey]: name };
    const write = agentId
      ? client.setAgentMetadata(agentId, patch)
      : client.setWorkspaceMetadata(workspaceId, patch);
    void write
      .catch(() => {
        /* Read-only hosts keep the deterministic fallback. */
      })
      .finally(() => saving.delete(key));
  }, [serverId, workspaceId, agentId, client, name, save, online]);
  return { name, theme };
}
export function WorkspaceGlyph(props: Identity) {
  const { name } = useIdentity(props);
  return <WorkspaceArt name={name} />;
}
export function ChatGlyph(props: Identity & { provider?: string }) {
  const { name } = useIdentity(props);
  const provider = useSessionStore(
    (state) =>
      props.provider ??
      (props.agentId
        ? state.sessions[props.serverId]?.agents.get(props.agentId)?.provider
        : undefined),
  );
  const Icon = useProviderIcon(provider ?? "", props.serverId);
  const { settings } = useAppSettings();
  return settings.showConversationBrands ? (
    <DensityIcon icon={Icon} size="sm" color="foregroundMuted" />
  ) : (
    <SymbolArt name={name} />
  );
}
