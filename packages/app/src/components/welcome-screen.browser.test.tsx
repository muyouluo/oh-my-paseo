import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Root } from "react-dom/client";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { createRegistriesRoot } from "@/core-actions/testing";
import { getHostRuntimeStore, type HostRuntimeSnapshot } from "@/runtime/host-runtime";
import type { HostProfile } from "@/types/host-connection";
import { CompactViewportContext } from "@/shell-layout/viewport-context";
import { i18n } from "@/i18n/i18next";
import { WelcomeScreen } from "./welcome-screen";
import { buildNewWorkspaceRoute } from "@/utils/host-routes";

void i18n;
const insets = { top: 12, left: 0, right: 0, bottom: 16 };
const state = vi.hoisted(() => ({
  router: { replace: vi.fn(), push: vi.fn() },
  hosts: new Map<string, { connectionStatus: string; lastOnlineAt: string | null }>(),
  listeners: new Set<() => void>(),
  add: vi.fn(),
}));
// Metro resolves the packaged icon through require(), which Vite does not expose.
vi.mock("@/components/icons/oh-my-paseo-mark", () => ({
  OhMyPaseoMark: () => null,
  OhMyPaseoWordmark: () => null,
}));
vi.mock("expo-router", () => ({ useRouter: () => state.router }));
vi.mock("@/hosts/add-host", () => ({
  useAddHost:
    ({ method }: { method: string }) =>
    () =>
      state.add(method),
}));
describe("WelcomeScreen", () => {
  let root: Root;
  let container: HTMLDivElement;
  beforeEach(() => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRegistriesRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    state.hosts.clear();
    expect(state.listeners.size).toBe(0);
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });
  function mount(compact: boolean) {
    const runtime = getHostRuntimeStore();
    const hosts = Array.from(state.hosts.keys(), (serverId) => ({ serverId }) as HostProfile);
    vi.spyOn(runtime, "getHosts").mockReturnValue(hosts);
    vi.spyOn(runtime, "getSnapshot").mockImplementation(
      (id) => (state.hosts.get(id) as HostRuntimeSnapshot | undefined) ?? null,
    );
    vi.spyOn(runtime, "subscribeAll").mockImplementation((notify) => {
      state.listeners.add(notify);
      return () => {
        state.listeners.delete(notify);
      };
    });
    act(() =>
      root.render(
        <CompactViewportContext.Provider value={compact}>
          <SafeAreaInsetsContext.Provider value={insets}>
            <WelcomeScreen />
          </SafeAreaInsetsContext.Provider>
        </CompactViewportContext.Provider>,
      ),
    );
  }

  it.each([true, false])(
    "orders available pairing methods and routes settings on web (compact=%s)",
    (compact) => {
      mount(compact);
      const choices = Array.from(
        container.querySelectorAll<HTMLElement>('[data-testid^="welcome-"]'),
      )
        .map((el) => el.dataset.testid)
        .filter((id) => id !== "welcome-screen" && id !== "welcome-open-settings");
      const methods = ["welcome-direct-connection", "welcome-paste-pairing-link"];
      expect(choices).toEqual(compact ? methods.toReversed() : methods);
      act(() =>
        container.querySelector<HTMLElement>('[data-testid="welcome-direct-connection"]')!.click(),
      );
      expect(state.add).toHaveBeenCalledWith("direct");
      act(() =>
        container.querySelector<HTMLElement>('[data-testid="welcome-open-settings"]')!.click(),
      );
      expect(state.router.push).toHaveBeenCalledWith("/settings");
      expect(state.router.replace).not.toHaveBeenCalled();
    },
  );

  it("redirects once to the earliest connected host after it comes online", () => {
    state.hosts.set("offline", { connectionStatus: "offline", lastOnlineAt: "2026-01-01" });
    for (const id of ["later", "first"])
      state.hosts.set(id, { connectionStatus: "online", lastOnlineAt: null });
    mount(false);
    expect(state.router.replace).not.toHaveBeenCalled();
    state.hosts.set("later", { connectionStatus: "online", lastOnlineAt: "2026-03-01" });
    state.hosts.set("first", { connectionStatus: "online", lastOnlineAt: "2026-02-01" });
    act(() => {
      for (const notify of state.listeners) notify();
    });
    act(() => {
      for (const notify of state.listeners) notify();
    });
    expect(state.router.replace).toHaveBeenCalledExactlyOnceWith(
      buildNewWorkspaceRoute({ serverId: "first" }),
    );
  });
});
