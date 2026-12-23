import { app, ipcMain, shell } from "electron";
import { stopDaemonInstance } from "@getpaseo/server/daemon-control";
import { runExternalCliJsonCommand } from "./daemon/cli/external.js";
import { resolvePaseoHome } from "@getpaseo/server/daemon-files";
import {
  createDaemonCommandHandlers,
  resolveDesktopDaemonStatus,
} from "./daemon/daemon-manager.js";
import { createForkUpdateHandlers } from "./daemon/oh-my-paseo-update.js";
import { createProviderInstaller } from "./daemon/provider-installer.js";
import { getDesktopSettingsStore } from "./settings/desktop-settings-electron.js";
import { latestPortableBuild } from "./preview.js";
import type { DesktopCommandHandler } from "./settings/desktop-settings-commands.js";

export {
  isDesktopManagedDaemonRunningSync,
  stopDesktopDaemonViaCli,
} from "./daemon/daemon-manager.js";

export function registerDaemonManager(
  options: Parameters<typeof createDaemonCommandHandlers>[0] = {},
) {
  const base = createDaemonCommandHandlers(options);
  const home = () => resolvePaseoHome(process.env);
  const running = async () => (await resolveDesktopDaemonStatus()).status === "running";
  const handlers: Record<string, DesktopCommandHandler> = {
    ...base,
    ...createProviderInstaller({
      enabled: app.isPackaged && process.platform === "win32" && process.arch === "x64",
      status: resolveDesktopDaemonStatus,
    }),
    ...createForkUpdateHandlers({
      home,
      running,
      managed: async () => (await getDesktopSettingsStore().get()).daemon.manageBuiltInDaemon,
      start: async () => {
        await base.start_desktop_daemon();
        return running();
      },
      stop: async (instance) => {
        // Fail closed if an old CLI cannot preserve live terminals.
        await stopDaemonInstance(home(), {
          instance,
          timeoutMs: 20000,
          keepTerminals: true,
          requestShutdown: async (ready) => {
            await runExternalCliJsonCommand([
              "daemon",
              "stop",
              "--host",
              ready.ownerEndpoint ?? ready.listen,
              "--keep-terminals",
              "--json",
            ]);
          },
        });
      },
    }),
    // A shared home may belong to another desktop. Replacement requires an
    // explicit handoff through the signed updater, even on a version mismatch.
    stop_desktop_daemon: (args, context) =>
      args?.reason === "version_mismatch" || args?.reason === "app_update"
        ? resolveDesktopDaemonStatus()
        : base.stop_desktop_daemon(args, context),
    check_app_update: () => ({ hasUpdate: false, currentVersion: app.getVersion() }),
    install_app_update: () => {
      throw new Error("Use the Oh My Paseo update channel");
    },
    oh_my_paseo_local_update: async (args) => {
      const build = await latestPortableBuild(process.execPath);
      if (build && args?.reveal === build.revision) shell.showItemInFolder(build.script);
      return build?.revision ?? null;
    },
  };
  ipcMain.handle("paseo:invoke", async (event, command: string, args?: Record<string, unknown>) => {
    if (!Object.hasOwn(handlers, command)) throw new Error("Unknown desktop command: " + command);
    return handlers[command](args, { senderWebContentsId: event.sender.id });
  });
}
