import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { within, waitFor } from "@testing-library/dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { ProviderInstallationSection } from "@/components/provider-installation-section";
import { useLocalProviderInstall } from "./use-local-provider-install";

void i18n;
const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/desktop/electron/invoke", () => ({ invokeDesktopCommand: invoke }));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useIsLocalDaemon: (id: string) => id === "local",
}));
vi.mock("@/constants/build-profile", async (original) => ({
  ...(await original<typeof import("@/constants/build-profile")>()),
  isOhMyPaseoBuild: true,
}));
const refresh = vi.fn(async () => {});
const reinspect = vi.fn(async () => true);

const state = {
  status: "ready",
  installation: {
    inspection: { status: "not_installed" },
    installUrl: "https://example.org/install",
  },
} as const;
const updates = { status: "hidden" } as const;
function Detail({ serverId, provider }: { serverId: string; provider: string }) {
  const install = useLocalProviderInstall({ serverId, provider, refresh, reinspect });
  return <ProviderInstallationSection install={install} state={state} updates={updates} />;
}
const dispose: Array<() => void> = [];
function mount(serverId = "local", provider = "antigravity") {
  const client = new QueryClient();
  const element = document.createElement("div");
  document.body.appendChild(element);
  const root = createRoot(element);
  const show = (id: string, name: string) =>
    act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <Detail key={name} serverId={id} provider={name} />
        </QueryClientProvider>,
      ),
    );
  show(serverId, provider);
  dispose.push(() => {
    act(() => root.unmount());
    client.clear();
    element.remove();
  });
  return { view: within(element), show };
}
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("paseoDesktop", { platform: "win32", invoke });
  vi.clearAllMocks();
  invoke.mockReset();
});
afterEach(() => {
  for (const close of dispose.splice(0)) close();
  vi.unstubAllGlobals();
});

it("does not query desktop installers when viewing a remote host", () => {
  const { view } = mount("remote");
  expect(invoke).not.toHaveBeenCalled();
  expect(view.queryByRole("button", { name: "Install locally" })).toBeNull();
  expect(view.getByRole("link", { name: "Install instructions" })).toBeTruthy();
});

it("preserves progress after navigation, scopes it to one provider and refreshes after installation", async () => {
  let finish!: () => void;
  const task = new Promise((resolve) => {
    finish = () => resolve({ error: null });
  });
  invoke.mockImplementation(async (command: string) =>
    command === "oh_my_paseo_provider_installers"
      ? [
          { provider: "antigravity", command: null },
          { provider: "codex", command: null },
        ]
      : task,
  );
  const { view, show } = mount();
  const button = await view.findByRole("button", { name: "Install locally" });
  act(() => button.click());
  await view.findByText("Installing…");
  expect(invoke).toHaveBeenCalledWith("oh_my_paseo_install_provider", {
    serverId: "local",
    provider: "antigravity",
  });
  show("local", "codex");
  expect(await view.findByRole("button", { name: "Install locally" })).toBeTruthy();
  show("local", "antigravity");
  expect(await view.findByText("Installing…")).toBeTruthy();
  finish();
  await waitFor(() => expect(refresh).toHaveBeenCalledWith(["antigravity"]));
  expect(reinspect).toHaveBeenCalledOnce();
  expect(
    invoke.mock.calls.filter(([name]) => name === "oh_my_paseo_install_provider"),
  ).toHaveLength(1);
});

it("reports a checksum rejection without pretending the provider was installed", async () => {
  invoke
    .mockResolvedValueOnce([{ provider: "antigravity", command: null }])
    .mockResolvedValue({ error: "integrity" });
  const { view } = mount();
  const button = await view.findByRole("button", { name: "Install locally" });
  act(() => button.click());
  await view.findByText(/checksum/);
  expect(view.getByRole("link", { name: "Install instructions" })).toBeTruthy();
  expect(refresh).not.toHaveBeenCalled();
  expect(reinspect).not.toHaveBeenCalled();
});
