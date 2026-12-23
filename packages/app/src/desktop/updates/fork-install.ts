import { create } from "zustand";
import { Platform } from "react-native";
import { requireNativeModule } from "expo-modules-core";
import type { TFunction } from "i18next";
import { isElectronRuntime } from "@/desktop/host";
import { invokeDesktopCommand } from "@/desktop/electron/invoke";
import type { DaemonServerInfo } from "@/stores/session-store";
import { checkForkUpdate, currentRevision, type ForkUpdate } from "./oh-my-paseo";

type Phase =
  | "idle"
  | "checking"
  | "applying"
  | "busy"
  | "queued"
  | "permission"
  | "failed"
  | "unavailable"
  | "migrated"
  | "restarting";
type Result = { kind: "busy"; count: number } | { kind: "restarting" | "migrated" };
interface State {
  phase: Phase;
  update: ForkUpdate | null;
  observeHost: (
    info: Pick<DaemonServerInfo, "serverId" | "desktopManaged"> & { ohMyPaseoRevision?: number },
  ) => void;
  check: (silent?: boolean) => Promise<void>;
  apply: () => Promise<void>;
  toggleWait: () => void;
}
interface AndroidInstaller {
  install: (revision: number, sha256: string) => Promise<"permission" | "opened">;
}
export function forkPlatform() {
  if (Platform.OS === "android") return "android";
  return isElectronRuntime() ? "windows" : "web";
}
async function perform(update: ForkUpdate): Promise<Phase> {
  if (update.kind === "reload") {
    window.location.reload();
    return "restarting";
  }
  if (update.kind === "download") {
    if (Platform.OS !== "android" || !update.digest) throw new Error("Missing APK checksum");
    const installer = requireNativeModule<AndroidInstaller>("OhMyPaseoUpdate");
    const status = await installer.install(update.revision, update.digest);
    return status === "permission" ? "permission" : "idle";
  }
  if (update.kind === "install" || update.kind === "migrate") {
    const result = await invokeDesktopCommand<Result>("oh_my_paseo_apply", {
      revision: update.kind === "migrate" ? 0 : update.revision,
    });
    return result.kind;
  }
  return "idle";
}

// The queue belongs to the app, so leaving Settings does not abandon an approved update.
export const useForkUpdates = create<State>((set, get) => ({
  phase: "idle",
  update: null,
  observeHost: (info) => {
    const { update } = get();
    if (
      update?.kind === "migrate" &&
      update.serverId &&
      update.serverId === info.serverId &&
      info.desktopManaged === true &&
      info.ohMyPaseoRevision === currentRevision
    ) {
      set({ phase: "migrated", update: null });
    }
  },
  check: async (silent = false) => {
    const { phase, update } = get();
    if (
      !["idle", "unavailable", "failed", "migrated"].includes(phase) ||
      (silent && update && update.kind !== "current")
    )
      return;
    set({ phase: "checking" });
    try {
      const platform = forkPlatform();
      const result =
        platform === "windows"
          ? await invokeDesktopCommand<ForkUpdate>("oh_my_paseo_check")
          : await checkForkUpdate(platform);
      set({ update: result, phase: "idle" });
    } catch {
      set(silent ? { phase } : { phase: "unavailable", update: null });
    }
  },
  apply: async () => {
    const { phase, update } = get();
    if (!update || !["idle", "permission", "queued", "failed"].includes(phase)) return;
    const queued = phase === "queued";
    set({ phase: "applying" });
    try {
      const next = await perform(update);
      // The upgraded host may have reconnected before the IPC response.
      if (get().update !== update) return;
      if (next === "migrated") {
        set({ phase: next, update: null });
        return;
      }
      set({ phase: queued && next === "busy" ? "queued" : next });
    } catch {
      if (get().update === update) set({ phase: "failed" });
    }
  },
  toggleWait: () => {
    const { phase } = get();
    if (phase === "busy") set({ phase: "queued" });
    if (phase === "queued") set({ phase: "idle" });
  },
}));

function basePresentation(t: TFunction, state: State) {
  const { update } = state;
  let hint: string | undefined;
  let action = t("settings.about.updates.download");
  const available = update && update.kind !== "current" && update.kind !== "preview";
  const title =
    available && "revision" in update
      ? t("desktop.updates.status.availableWithVersion", { version: "R" + update.revision })
      : t("settings.about.updates.label");
  if (update?.kind === "install") action = t("workbench.installRestart");
  if (update?.kind === "reload") action = t("common.actions.reload");
  if (update?.kind === "preview") hint = t("workbench.isolated");
  if (update?.kind === "migrate") {
    action = t("workbench.adopt");
    hint = t("workbench.adoptHint");
  }
  if (update?.kind === "current")
    hint =
      forkPlatform() === "web" ? t("workbench.siteCurrent") : t("desktop.updates.status.upToDate");
  return { title, hint, action, available };
}

export function forkPresentation(t: TFunction, state: State) {
  const { phase } = state;
  const { title, available, ...base } = basePresentation(t, state);
  let { hint, action } = base;
  switch (phase) {
    case "checking":
      action = t("settings.about.updates.checking");
      break;
    case "busy":
      hint = t("workbench.tasksRunning");
      action = t("workbench.waitIdle");
      break;
    case "queued":
      hint = t("workbench.queued");
      action = t("common.actions.cancel");
      break;
    case "permission":
      hint = t("workbench.installPermission");
      break;
    case "failed":
      hint = t("workbench.installFailed");
      break;
    case "unavailable":
      hint =
        forkPlatform() === "web"
          ? t("desktop.updates.status.failed")
          : t("workbench.releaseUnavailable");
      break;
    case "applying":
    case "restarting":
      action = t("workbench.applying");
      break;
    case "migrated":
      hint = t("workbench.adopted");
      break;
  }
  const disabled = ["checking", "applying", "restarting"].includes(phase);
  const waiting = phase === "busy" || phase === "queued";
  return {
    title,
    action,
    hint,
    available,
    disabled,
    onPress: waiting ? state.toggleWait : state.apply,
  };
}
