import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserWindow } from "electron";
import { createCloseToTray } from "./close-to-tray.js";

const mocks = vi.hoisted(() => ({
  menu: [] as Array<{ click?: () => void; label?: string }>,
  tray: null as EventEmitter | null,
  app: null as EventEmitter | null,
  destroy: vi.fn(),
  quit: vi.fn(),
}));

vi.mock("electron", async () => {
  const events = await import("node:events");
  const app = Object.assign(new events.EventEmitter(), {
    getLocale: () => "zh-CN",
    quit: mocks.quit,
  });
  mocks.app = app;
  return {
    app,
    Menu: {
      buildFromTemplate: (items: typeof mocks.menu) => {
        mocks.menu = items;
        return items;
      },
    },
    Tray: class extends events.EventEmitter {
      constructor() {
        super();
        mocks.tray = this;
      }
      setContextMenu() {}
      setToolTip() {}
      isDestroyed() {
        return false;
      }
      destroy = mocks.destroy;
    },
  };
});

function createWindow() {
  const win = Object.assign(new EventEmitter(), {
    isFocused: vi.fn(() => false),
    minimize: vi.fn(),
    isMinimized: () => true,
    isDestroyed: () => false,
    focus: vi.fn(),
    restore: vi.fn(),
    hide: vi.fn(),
    show: vi.fn(),
  });
  function close() {
    const preventDefault = vi.fn();
    win.emit("close", { preventDefault });
    return preventDefault.mock.calls.length !== 0;
  }
  return { win: win as unknown as BrowserWindow, close };
}

beforeEach(() => {
  mocks.app?.removeAllListeners();
  vi.clearAllMocks();
});

describe("Windows close to tray", () => {
  it("toggles the last focused workbench without closing it or losing secondary windows", () => {
    const tray = createCloseToTray("icon.ico", "Oh My Paseo");
    const { win } = createWindow();
    tray.register(win);
    win.emit("focus");
    vi.mocked(win.isFocused).mockReturnValue(true);
    tray.toggle();
    expect(win.hide).toHaveBeenCalledOnce();
    vi.mocked(win.isFocused).mockReturnValue(false);
    tray.toggle();
    expect(win.restore).toHaveBeenCalledOnce();
    expect(win.focus).toHaveBeenCalledOnce();
    const other = createWindow().win;
    tray.register(other);
    vi.mocked(win.isFocused).mockReturnValue(true);
    tray.toggle();
    expect(win.minimize).toHaveBeenCalledOnce();
    expect(other.hide).not.toHaveBeenCalled();
  });

  it("keeps the final window, reuses it on relaunch, and restores it on icon clicks", () => {
    const tray = createCloseToTray("icon.ico", "Oh My Paseo");
    const { win, close } = createWindow();
    tray.register(win);
    expect(tray.restoreHidden()).toBe(false);
    expect(close()).toBe(true);
    expect(win.hide).toHaveBeenCalledOnce();
    expect(tray.restoreHidden()).toBe(true);
    expect(tray.restoreHidden()).toBe(false);
    expect(win.show).toHaveBeenCalledOnce();
    close();
    mocks.tray?.emit("click");
    expect(win.restore).toHaveBeenCalledTimes(2);
    expect(win.focus).toHaveBeenCalledTimes(2);
    expect(mocks.quit).not.toHaveBeenCalled();
  });

  it("closes extra windows and lets explicit Quit or an update terminate the final one", () => {
    const tray = createCloseToTray("icon.ico", "Oh My Paseo");
    const first = createWindow(),
      second = createWindow();
    tray.register(first.win);
    tray.register(second.win);
    expect(second.close()).toBe(false);
    second.win.emit("closed");
    expect(first.close()).toBe(true);
    expect(mocks.menu.at(-1)?.label).toBe("退出 Oh My Paseo");
    mocks.menu.at(-1)?.click?.();
    expect(mocks.quit).toHaveBeenCalledOnce();
    mocks.app?.emit("before-quit");
    expect(first.close()).toBe(false);
    mocks.app?.emit("will-quit");
    expect(mocks.destroy).toHaveBeenCalledOnce();
  });
});
