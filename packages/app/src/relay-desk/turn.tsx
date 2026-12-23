import { useCallback, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { TurnContext, type StartRelay } from "./turn-button";
import { useOptionalToast } from "@/contexts/toast-context";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { RelayDesk } from "./index";
import type { Clip } from "./model";
import { useRelayDeskState } from "./use-relay-desk-state";

// Own the selection above the virtualized rows so scrolling a turn out of view
// cannot dismiss its desk. Resolve the origin from this pane, not the active tab.
export function RelayTurnScope({
  serverId,
  agentId,
  readOnly,
  children,
}: {
  serverId: string;
  agentId: string;
  readOnly: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const toast = useOptionalToast();
  const [source, setSource, enabled] = useRelayDeskState<Clip | null>(null, readOnly);
  const close = useCallback(() => setSource(null), [setSource]);
  const start = useCallback<StartRelay>(
    (text, time) => {
      const session = useSessionStore.getState().sessions[serverId];
      const agent = session?.agents.get(agentId);
      const host = getHostRuntimeStore()
        .getHosts()
        .find((h) => h.serverId === serverId);
      const workspace = agent?.workspaceId && session?.workspaces.get(agent.workspaceId);
      if (
        !host ||
        !agent ||
        agent.archivedAt ||
        !workspace ||
        workspace.archivingAt ||
        !text.trim()
      ) {
        toast?.error(t("relayDesk.unavailable"));
        return;
      }
      setSource({
        key: JSON.stringify([serverId, agentId]),
        host: host.label,
        serverId,
        workspaceId: workspace.id,
        title: agent.title?.trim() || workspace.name,
        workspace: workspace.title || workspace.name,
        provider: agent.provider,
        text,
        timestamp: time.toISOString(),
      });
    },
    [agentId, serverId, setSource, toast, t],
  );
  return (
    <TurnContext.Provider value={enabled ? start : null}>
      {children}
      {source ? <RelayDesk initial={source} onClose={close} onNavigate={close} /> : null}
    </TurnContext.Provider>
  );
}
