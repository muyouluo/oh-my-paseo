import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ActionRegistryProvider, createActionRegistry, createActionScopeStore } from "@/actions";
import { darkTheme, lightTheme } from "@/styles/theme";
import * as settings from "@/components/settings";

import { RelaySettings } from "../../../../oh-my-paseo/shared-relay/plugin/client/relay-settings";

const call = vi.fn();
const host = { id: "one", label: "测试" };
const compactLayout = { compact: true, platform: "web" as const };
const wideLayout = { compact: false, platform: "web" as const };
describe("Private relay settings", () => {
  it.each([350, 780])("keeps invitation and error controls usable at %i px", async (width) => {
    const data = {
      ok: true,
      mode: "off",
      online: false,
      address: "",
      restorable: false,
      message: "",
    };
    call
      .mockReset()
      .mockResolvedValueOnce(data)
      .mockResolvedValueOnce({ ...data, ok: false, message: "邀请码已失效" });
    const container = document.createElement("div");
    container.style.width = width + "px";
    document.body.appendChild(container);
    const root = createRoot(container);
    const cache = new QueryClient();
    const scopes = createActionScopeStore();
    const layout = width < 400 ? compactLayout : wideLayout;
    const actions = createActionRegistry({ scopes });
    try {
      await act(async () => {
        root.render(
          <QueryClientProvider client={cache}>
            <ActionRegistryProvider actions={actions} scopes={scopes}>
              <RelaySettings
                ui={settings}
                call={call}
                host={host}
                layout={layout}
                theme={width < 400 ? darkTheme : lightTheme}
              />
            </ActionRegistryProvider>
          </QueryClientProvider>,
        );
      });
      await vi.waitFor(() => expect(container.textContent).toContain("测试连接"));
      expect(container.querySelector('input[type="password"]')).toBeTruthy();
      expect(container.querySelector('input[placeholder="relay.example.com:443"]')).toBeTruthy();
      const button = Array.from(
        container.querySelectorAll<HTMLElement>('button, [role="button"]'),
      ).find((el) => el.textContent === "测试");
      expect(button).toBeTruthy();
      await act(async () => button?.click());
      await vi.waitFor(() => expect(container.textContent).toContain("邀请码已失效"));
      expect(call).toHaveBeenLastCalledWith({ action: "check", address: data.address, code: "" });
      expect(container.scrollWidth).toBeLessThanOrEqual(width + 1);
    } finally {
      act(() => root.unmount());
      cache.clear();
      container.remove();
    }
  });
});
