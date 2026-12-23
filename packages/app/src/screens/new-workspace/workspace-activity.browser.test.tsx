import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { it, expect, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { CompactViewportContext } from "@/shell-layout/viewport-context";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { WorkspaceActivity } from "./workspace-activity";

const structure = { projects: [], unownedWorkspaceKeys: [], serverIds: ["s"] };
const { navigate, rows } = vi.hoisted(() => ({ navigate: vi.fn(), rows: new Map() }));
vi.mock("@/stores/navigation-active-workspace-store", () => ({ navigateToWorkspace: navigate }));
vi.mock("@/hooks/use-sidebar-workspace-entries", () => ({
  useSidebarWorkspaceEntries: () => rows,
}));
vi.mock("@/hooks/use-directory-demand", () => ({ useDirectoryDemand: () => {} }));
vi.mock("@/composer/draft/prompt-suggestions", () => ({ StarterPrompts: () => null }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it.each([false, true])(
  "opens the selected pending chat without changing ordinary navigation, compact=%s",
  async (compact) => {
    const host = document.createElement("div");
    host.style.width = compact ? "360px" : "900px";
    document.body.appendChild(host);
    const root = createRoot(host);
    const at = new Date();
    const workspaceKey = "s:w";
    const layout = useWorkspaceLayoutStore.getState();
    layout.hideAgent(workspaceKey, "verify");
    layout.hideAgent(workspaceKey, "design");
    rows.set(workspaceKey, {
      workspaceKey,
      serverId: "s",
      workspaceId: "w",
      name: "Login",
      projectName: "App",
      statusBucket: "needs_input",
      createdAt: at,
      conversations: {
        counts: { running: 1, needs_input: 1, failed: 1 },
        review: [
          { agentId: "design", title: "Design", status: "failed", at },
          { agentId: "verify", title: "Verify", status: "needs_input", at },
        ],
      },
    });
    const find = (id: string) => host.querySelector<HTMLElement>('[data-testid="' + id + '"]');
    const click = (id: string) =>
      act(async () => {
        expect(find(id)).toBeTruthy();
        find(id)!.click();
      });
    try {
      await act(async () =>
        root.render(
          <I18nextProvider i18n={i18n}>
            <SafeAreaProvider>
              <CompactViewportContext.Provider value={compact}>
                <WorkspaceActivity
                  structure={structure}
                  serverId="s"
                  limit={5}
                  compact={compact}
                  draft={null}
                />
              </CompactViewportContext.Provider>
            </SafeAreaProvider>
          </I18nextProvider>,
        ),
      );
      await click("workbench-resume-w");
      expect(navigate).toHaveBeenLastCalledWith({ serverId: "s", workspaceId: "w" });
      await click("workbench-review");
      expect(find("workbench-review-verify")?.textContent).toContain("Verify");
      expect(find("workbench-review-design")?.textContent).toContain("Design");
      await click("workbench-review-verify");
      expect(navigate).toHaveBeenLastCalledWith({
        serverId: "s",
        workspaceId: "w",
        target: { kind: "agent", agentId: "verify" },
      });
      expect(useWorkspaceLayoutStore.getState().hiddenAgentIdsByWorkspace[workspaceKey]).toEqual(
        new Set(["design"]),
      );
    } finally {
      await act(async () => root.unmount());
      layout.purgeWorkspace(workspaceKey);
      host.remove();
      navigate.mockClear();
    }
  },
);
