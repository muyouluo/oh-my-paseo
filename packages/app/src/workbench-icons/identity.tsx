import { useEffect, type ReactElement } from "react";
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
  optionsFor,
  storedSymbol,
  type IconTheme,
} from "./catalog";
import { selectWorkspaceSymbol, workspaceSymbolSettings, type WorkspaceSymbol } from "./workspace";
import { SymbolArt } from "./art";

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
  if (!agentId) return selectWorkspaceSymbol(session, workspaceId);
  const { theme, writable } = workspaceSymbolSettings(session, workspaceId);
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
export function useIdentity(props: Identity) {
  const { serverId, workspaceId, agentId } = props;
  const { name, theme, save } = useSessionStore(
    useShallow((state) => selectIdentity(state.sessions[serverId], workspaceId, agentId)),
  );
  useSaveSymbol(props, name, save);
  return { name, theme };
}

function useSaveSymbol({ serverId, workspaceId, agentId }: Identity, name: string, save: boolean) {
  const client = useHostRuntimeClient(serverId);
  const online = useHostRuntimeIsConnected(serverId);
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
}

// Rows are retained when a compact sidebar closes. Their displayed icon must
// follow the same snapshot as the rest of the row, without a live store subscription.
export function WorkspaceGlyph(props: Identity & { symbol?: WorkspaceSymbol }) {
  const symbol = props.symbol ?? selectWorkspaceSymbol(undefined, props.workspaceId);
  useSaveSymbol(props, symbol.name, symbol.save);
  return <SymbolArt name={symbol.name} size={18} />;
}

function ConversationSymbol(props: Identity) {
  const { name } = useIdentity(props);
  return <SymbolArt name={name} />;
}

function AgentGlyph(props: Identity & { provider?: string }) {
  const provider = useSessionStore((state) => {
    if (props.provider || !props.agentId) return props.provider;
    const session = state.sessions[props.serverId];
    return (session?.agents.get(props.agentId) ?? session?.agentDetails.get(props.agentId))
      ?.provider;
  });
  const Icon = useProviderIcon(provider ?? "", props.serverId);
  return <DensityIcon icon={Icon} size="sm" color="foregroundMuted" />;
}

// The tab descriptor already resolved the provider icon, size and active colour.
// Only subscribe to and persist per-conversation symbols in the optional custom mode.
export function ChatGlyph({
  children,
  ...props
}: Identity & { provider?: string; children?: ReactElement }) {
  const { settings } = useAppSettings();
  if (!settings.showConversationBrands) return <ConversationSymbol {...props} />;
  return children ?? <AgentGlyph {...props} />;
}
