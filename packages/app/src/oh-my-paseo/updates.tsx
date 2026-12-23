import { useEffect } from "react";
import { Platform } from "react-native";
import { useTranslation } from "react-i18next";
import { useSidebarCallouts } from "@/contexts/sidebar-callout-context";
import { invokeDesktopCommand } from "@/desktop/electron/invoke";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { forkPlatform, forkPresentation, useForkUpdates } from "@/desktop/updates/fork-install";

const CHECK_INTERVAL_MS = 30 * 60 * 1000;

export function UpdateCalloutSource() {
  const callouts = useSidebarCallouts();
  const { t } = useTranslation();
  const state = useForkUpdates();
  const { phase, update, apply, check } = state;
  useEffect(() => {
    if (forkPlatform() === "windows")
      void invokeDesktopCommand("oh_my_paseo_ready").catch(() => undefined);
    if (Platform.OS !== "web" && Platform.OS !== "android") return;
    const first = setTimeout(() => void check(true), 12000);
    const timer = setInterval(() => void check(true), CHECK_INTERVAL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [check]);
  useEffect(() => {
    if (phase !== "queued") return;
    const timer = setTimeout(() => void apply(), 20000);
    return () => clearTimeout(timer);
  }, [phase, apply]);
  useEffect(() => {
    const view = forkPresentation(t, state);
    if (!view.available || !update) return;
    const version = "revision" in update ? String(update.revision) : "legacy";
    return callouts.show({
      id: "fork-update",
      priority: 150,
      dismissalKey: "omp-" + version + "-" + phase,
      title: view.title,
      description: view.hint,
      variant: phase === "failed" ? "error" : "default",
      actions: [
        { label: view.action, onPress: view.onPress, variant: "primary", disabled: view.disabled },
      ],
      testID: "fork-update-callout",
    });
  }, [callouts, phase, state, t, update]);
  return update?.kind === "migrate" && update.serverId ? (
    <MigrationObserver serverId={update.serverId} />
  ) : null;
}

function MigrationObserver({ serverId }: { serverId: string }) {
  const connected = useHostRuntimeIsConnected(serverId);
  const info = useSessionStore((state) => state.sessions[serverId]?.serverInfo);
  const observeHost = useForkUpdates((state) => state.observeHost);
  useEffect(() => {
    if (connected && info) observeHost(info);
  }, [connected, info, observeHost]);
  return null;
}
