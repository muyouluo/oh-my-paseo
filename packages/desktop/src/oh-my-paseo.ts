import path from "node:path";
import { app } from "electron";
import { resolvePaseoHome } from "@getpaseo/server/daemon-files";
import { providerEnvironment } from "./daemon/provider-installer.js";
import { OH_MY_PASEO_PRODUCT } from "./distribution.js";
import { preparePreview, ensurePreviewConfig } from "./preview.js";
import { createCloseToTray } from "./window/close-to-tray.js";

// This entry is used solely by our Windows distribution. Set the profile before
// loading any of Paseo's modules that initialize logging, paths or the daemon.
const preview = preparePreview(process.env, process.execPath);
const profile =
  process.env.PASEO_ELECTRON_USER_DATA_DIR?.trim() ||
  path.join(app.getPath("appData"), OH_MY_PASEO_PRODUCT);
const title = preview
  ? OH_MY_PASEO_PRODUCT + " · Preview " + preview.slice(0, 6)
  : OH_MY_PASEO_PRODUCT;
process.env.PASEO_TEST_APP_NAME = title;
// Only an explicit override (including Preview) should disable the daily updater.
app.setPath("userData", profile);
app.setPath("sessionData", profile);
app.setAppLogsPath(path.join(profile, "logs"));
app.setAppUserModelId("io.github.muyouluo.ohmypaseo" + (preview ? ".preview." + preview : ""));
if (preview) ensurePreviewConfig(resolvePaseoHome(process.env));
Object.assign(process.env, providerEnvironment(process.env, resolvePaseoHome(process.env)));

let tray: ReturnType<typeof createCloseToTray> | undefined;
app.on("browser-window-created", (_, window) => {
  if (window.getTitle() !== title || window.getParentWindow()) return;
  try {
    tray ??= createCloseToTray(path.join(process.resourcesPath, "icon.ico"), title);
    tray.register(window);
  } catch (error) {
    console.warn("Tray unavailable", error);
  }
});

// The distribution builder composes only this import. A normal Paseo build
// keeps its own main.js, preload and update service unchanged.
void import("./main.js").catch((error) => {
  console.error("Unable to start desktop", error);
  app.exit(1);
});
