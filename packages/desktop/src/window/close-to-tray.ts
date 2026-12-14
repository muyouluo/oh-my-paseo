import { app, Menu, Tray, type BrowserWindow } from "electron";

// Count only workbench windows. Webview popups and native dialogs must not decide
// whether the last workbench window remains available for a connected phone.
export function createCloseToTray(icon: string, title: string) {
  const windows = new Set<BrowserWindow>();
  let hidden: BrowserWindow | null = null;
  let quitting = false;
  const chinese = app.getLocale().toLowerCase().startsWith("zh");
  const tray = new Tray(icon);
  function restore() {
    const win = hidden ?? Array.from(windows).at(-1);
    if (quitting || !win || win.isDestroyed()) return false;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    hidden = null;
    return true;
  }
  tray.setToolTip(title);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: (chinese ? "打开 " : "Open ") + title, click: restore },
      { type: "separator" },
      { label: (chinese ? "退出 " : "Quit ") + title, click: () => app.quit() },
    ]),
  );
  tray.on("click", restore);
  app.once("before-quit", () => {
    quitting = true;
  });
  app.once("will-quit", () => tray.destroy());

  return {
    restoreHidden: () => Boolean(hidden && restore()),
    register(win: BrowserWindow) {
      windows.add(win);
      win.on("show", () => {
        if (hidden === win) hidden = null;
      });
      win.on("closed", () => {
        windows.delete(win);
        if (hidden === win) hidden = null;
      });
      win.on("close", (event) => {
        if (quitting || windows.size !== 1 || tray.isDestroyed() || event.defaultPrevented) return;
        event.preventDefault();
        hidden = win;
        win.hide();
      });
    },
  };
}
