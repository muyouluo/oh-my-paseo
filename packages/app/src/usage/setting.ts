import { useMutation } from "@tanstack/react-query";
import { useCallback } from "react";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostFeature } from "@/runtime/host-features";
import { useSessionStore } from "@/stores/session-store";

/** Host policy comes from the live daemon config replica. */
export function useUsageSetting(serverId: string | null) {
  const supported = useSessionStore((state) =>
    Boolean(serverId && state.sessions[serverId]?.serverInfo?.features?.usageSetting),
  );
  const { config, patchConfig } = useDaemonConfig(supported ? serverId : null);
  const supportsAfterTurn = useHostFeature(serverId, "antigravityUsageAfterTurn");
  const mutation = useMutation({
    mutationFn: (usage: { enabled: boolean } | { antigravityAfterTurn: boolean }) =>
      patchConfig({ usage }),
  });
  const { mutate } = mutation;
  const setEnabled = useCallback((enabled: boolean) => mutate({ enabled }), [mutate]);
  const setAfterTurn = useCallback(
    (antigravityAfterTurn: boolean) => mutate({ antigravityAfterTurn }),
    [mutate],
  );
  const turnOn = useCallback(() => setEnabled(true), [setEnabled]);
  return {
    supported,
    supportsAfterTurn,
    afterTurn: config?.usage?.antigravityAfterTurn === true,
    setAfterTurn,
    saving: mutation.isPending,
    error: mutation.error,
    // COMPAT(usageSetting): added in v0.14, remove after 2027-05-01.
    enabled: !supported || (config !== null && config.usage?.enabled !== false),
    ready: !supported || config !== null,
    setEnabled,
    turnOn,
  };
}
