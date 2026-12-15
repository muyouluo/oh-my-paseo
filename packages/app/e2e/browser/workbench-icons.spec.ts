import { basename } from "node:path";
import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import {
  openArchivedAgentFromMenu,
  openArchivedAgentsMenu,
} from "../support/helpers/archived-agents";
import {
  closeWorkspaceAgentTab,
  unarchiveAgentFromConversation,
} from "../support/helpers/archive-tab";
import { gotoWorkspace } from "../support/helpers/launcher";
import {
  seedMockAgentWorkspace,
  seedRunningMockAgentWorkspace,
} from "../support/helpers/mock-agent";
import { closeSidebarDisplayPreferences, openSidebarDisplayPage } from "../support/helpers/sidebar";
import { getServerId } from "../support/helpers/server-id";

async function toggleAgentIcons(page: Page) {
  await openSidebarDisplayPage(page, "sidebar-display-show");
  await page.getByTestId("sidebar-model-brands").click();
  await closeSidebarDisplayPreferences(page);
}

function trackQueueErrors(page: Page) {
  const failures: string[] = [];
  page.on("console", (event) => {
    if (event.type() === "error" && event.text().includes("Subscription failed")) {
      failures.push(event.text());
    }
  });
  return failures;
}

test("restores the conversation icon from archived history and supports the brand preference", async ({
  page,
}) => {
  test.setTimeout(85000);
  const queueErrors = trackQueueErrors(page);
  const seed = await seedMockAgentWorkspace({
    repoPrefix: "Lighthouse-",
    title: "History sample",
    initialPrompt: "Keep this line in the history",
  });
  try {
    await seed.client.createAgent({
      provider: "mock",
      cwd: seed.cwd,
      workspaceId: seed.workspaceId,
      title: "Another conversation",
      modeId: "load-test",
      model: "e2e-fast-stream",
    });
    await page.setViewportSize({ width: 1440, height: 870 });
    await gotoWorkspace(page, seed.workspaceId);
    const chat = page.getByTestId("workspace-tab-agent_" + seed.agentId);
    await chat.click();
    const message = page
      .getByTestId("user-message")
      .filter({ hasText: "Keep this line in the history" });
    await expect(message).toBeVisible();
    await expect(chat.getByTestId(/^symbol-/)).toHaveCount(0);
    await expect(chat.locator("svg").first()).toBeVisible();
    await chat.click({ button: "right" });
    await expect(page.getByTestId("workspace-chat-archive")).toBeVisible();
    await expect(page.getByTestId("workspace-chat-icon")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await toggleAgentIcons(page);
    await chat.click({ button: "right" });
    await page.getByTestId("workspace-chat-icon").click();
    await page.getByTestId("icon-choice-rocket").click();
    const icon = chat.getByTestId("symbol-rocket");
    await expect(icon).toBeVisible();
    await chat.click({ button: "right" });
    await page.getByTestId("workspace-chat-archive").click();
    await expect(chat).toHaveCount(0);
    await openArchivedAgentsMenu(page);
    await openArchivedAgentFromMenu(page, "History sample");
    await unarchiveAgentFromConversation(page);
    await expect(icon).toBeVisible();
    await expect(message).toBeVisible();
    await page.getByTestId("sidebar-display-preferences-menu").filter({ visible: true }).click();
    await page.getByTestId("sidebar-display-show").click();
    await page.getByTestId("sidebar-model-brands").click();
    await expect(icon).toHaveCount(0);
    await page.getByTestId("sidebar-model-brands").click();
    await expect(icon).toBeVisible();
    await page.goto("about:blank");
    expect(queueErrors).toEqual([]);
  } finally {
    await seed.cleanup();
  }
});

test("running conversation needs confirmation and passes status up on collapse", async ({
  page,
}, info) => {
  test.setTimeout(90000);
  const queueErrors = trackQueueErrors(page);
  const seed = await seedRunningMockAgentWorkspace({
    repoPrefix: "Journey-",
    title: "检查测试结果",
    model: "five-minute-stream",
    initialPrompt: "Check the latest test results",
  });
  try {
    await page.setViewportSize({ width: 1440, height: 860 });
    await gotoWorkspace(page, seed.workspaceId);
    const tab = "agent_" + seed.agentId;
    const project = page
      .locator('[data-testid^="sidebar-project-row-"]')
      .filter({ hasText: basename(seed.cwd) });
    const chat = page.getByTestId("workspace-tab-" + tab);
    const key = getServerId() + ":" + seed.workspaceId;
    const row = page.getByTestId("sidebar-workspace-row-" + key).first();
    const badge = "project-status-badge";
    await expect(row.getByTestId(badge)).toBeVisible({ timeout: 18000 });
    await page
      .getByText("Check the latest test results", { exact: true })
      .first()
      .waitFor({ state: "visible", timeout: 8000 });
    await page.screenshot({ path: info.outputPath("running.png") });
    await row.click();
    await chat.click();
    await page.keyboard.press("Alt+Shift+w");
    await expect(chat).toHaveCount(0);
    await page.reload();
    await expect(row.getByTestId(badge)).toBeVisible({ timeout: 18000 });
    await expect(chat).toHaveCount(0);
    expect((await seed.client.fetchAgent({ agentId: seed.agentId }))?.agent.status).toBe("running");
    await page.getByTestId("workspace-all-conversations").filter({ visible: true }).first().click();
    await page.getByTestId("workspace-conversation-" + tab).click();
    await expect(chat).toBeVisible();
    await expect(row.getByTestId(badge)).toBeVisible();
    await expect(project.getByTestId(badge)).toHaveCount(0);
    await project.click();
    await expect(project.getByTestId(badge)).toBeVisible();
    await project.click();
    await chat.click({ button: "right" });
    const archive = page.getByTestId("workspace-chat-archive");
    const dialogs: string[] = [];
    page.once("dialog", (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    await archive.click();
    expect(dialogs[0]).toContain("Archive running agent");
    await expect(chat).toBeVisible();
    page.once("dialog", (d) => {
      dialogs.push(d.message());
      void d.accept();
    });
    await chat.click({ button: "right" });
    await archive.click();
    expect(dialogs).toHaveLength(2);
    await expect(chat).toHaveCount(0);
    await expect
      .poll(async () => (await seed.client.fetchAgent({ agentId: seed.agentId }))?.agent.archivedAt)
      .toBeTruthy();
    await page.getByTestId("undo-chat-archive").click();
    await expect(chat).toBeVisible();
    await expect
      .poll(async () => (await seed.client.fetchAgent({ agentId: seed.agentId }))?.agent.status)
      .not.toBe("running");
    await page.goto("about:blank");
    expect(queueErrors).toEqual([]);
  } finally {
    await seed.cleanup();
  }
});

test("workspace tabs own conversations, icon sync, archive and undo", async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(110000);
  const queueErrors = trackQueueErrors(page);
  const seed = await seedMockAgentWorkspace({ repoPrefix: "Orchard-", title: "对比 CI 耗时" });
  try {
    const other = await seed.client.createAgent({
      provider: "mock",
      cwd: seed.cwd,
      workspaceId: seed.workspaceId,
      title: "讨论会话状态图标",
      modeId: "load-test",
      model: "e2e-fast-stream",
    });
    await page.setViewportSize({ width: 1440, height: 860 });
    await gotoWorkspace(page, seed.workspaceId);
    const first = page.getByTestId("workspace-tab-agent_" + seed.agentId);
    const second = page.getByTestId("workspace-tab-agent_" + other.id);
    const key = getServerId() + ":" + seed.workspaceId;
    const row = page.getByTestId("sidebar-workspace-row-" + key).first();
    const current = page
      .locator('[data-testid^="workspace-tab-agent_"][aria-selected="true"]')
      .first();
    const project = page
      .locator('[data-testid^="sidebar-project-row-"]')
      .filter({ hasText: basename(seed.cwd) });
    await first.click({ timeout: 18000 });
    await project.hover();
    await expect(project.getByTestId(/^sidebar-project-more-/)).toHaveCount(0);
    await row.hover();
    await expect(row.getByTestId(/^sidebar-workspace-kebab-/)).toHaveCount(0);
    await first.hover();
    await expect(first.getByTestId("sidebar-chat-more")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-global-new-workspace")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-pair-phone")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-archived-section-header")).toHaveCount(0);
    await expect(current).toHaveText("对比 CI 耗时");
    await expect(row).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('[data-testid^="workspace-tab-agent_"]')).toHaveCount(2);
    await expect(page.getByTestId("sidebar-open-chats")).toHaveCount(0);
    await project.click();
    await expect(row).toHaveCount(0);
    await expect(project).toHaveAttribute("aria-selected", "true");
    await project.click();
    await row.click();
    await second.click();
    await expect(current).toHaveText("讨论会话状态图标");
    await first.click();
    await expect(first).toHaveAttribute("aria-selected", "true");
    await expect(first).toBeVisible();
    await expect(row.getByTestId(/^symbol-/)).toBeVisible();
    await expect(first.getByTestId(/^symbol-/)).toHaveCount(0);
    await toggleAgentIcons(page);
    await first.click({ button: "right" });
    for (const id of [
      "workspace-tab-context-agent_" + seed.agentId + "-rename",
      "workspace-chat-icon",
      "workspace-chat-archive",
    ]) {
      await expect(page.getByTestId(id).locator("svg")).toBeVisible();
    }
    await page.getByTestId("workspace-chat-icon").hover();
    await page.screenshot({ path: info.outputPath("chat-menu.png"), animations: "disabled" });
    await page.getByTestId("workspace-chat-icon").click({ timeout: 6000 });
    await page.getByTestId("icon-theme-picker").click();
    await page.getByTestId("icon-theme-forest").click();
    await page.getByTestId("icon-choice-fox").hover();
    await page.screenshot({ path: info.outputPath("picker.png") });
    await page.getByTestId("icon-choice-fox").click();
    await expect(first.getByTestId("symbol-fox")).toBeVisible();
    await expect(current.getByTestId("symbol-fox")).toBeVisible();
    await first.click({ button: "right" });
    await page.getByTestId("workspace-tab-context-agent_" + seed.agentId + "-rename").click();
    await page
      .getByTestId("workspace-tab-rename-modal-agent-" + seed.agentId + "-input")
      .fill("核对 CI 耗时");
    await page.getByTestId("workspace-tab-rename-modal-agent-" + seed.agentId + "-submit").click();
    await expect(current).toHaveText("核对 CI 耗时");
    await expect(current.getByTestId("symbol-fox")).toBeVisible();
    await row.click({ button: "right" });
    await expect(page.getByTestId("sidebar-workspace-icon").locator("svg")).toBeVisible();
    await page.getByTestId("sidebar-workspace-icon").click();
    await page.getByTestId("icon-theme-picker").click();
    await page.getByTestId("icon-theme-ocean").click();
    await page.getByTestId("icon-choice-dolphin").click();
    await expect(row.getByTestId("symbol-dolphin")).toBeVisible();
    await project.click({ button: "right" });
    await expect(page.getByTestId("sidebar-project-icon").locator("svg")).toBeVisible();
    await page.getByTestId("sidebar-project-icon").click();
    await page.getByTestId("icon-theme-picker").click();
    await page.getByTestId("icon-theme-forest").click();
    await page.getByTestId("icon-choice-owl").click();
    await page.getByTestId("project-appearance-save").click();
    await expect(project.getByTestId("symbol-owl")).toBeVisible();
    await page.reload();
    await expect(first.getByTestId("symbol-fox")).toBeVisible({ timeout: 20000 });
    await expect(row.getByTestId("symbol-dolphin")).toBeVisible();
    await expect(project.getByTestId("symbol-owl")).toBeVisible();
    await first.click();
    await page.mouse.move(600, 350);
    await page.screenshot({ path: info.outputPath("sidebar.png") });
    // A separate browser profile shares the host connection only, with no icon or replica cache.
    const { origins } = await page.context().storageState();
    const allowed = new Set(["@paseo:e2e", "@paseo:daemon-registry", "@paseo:onboarding"]);
    const peer = await browser.newPage({
      baseURL,
      colorScheme: "dark",
      viewport: { width: 1376, height: 824 },
      storageState: {
        cookies: [],
        origins: origins.map((origin) => ({
          origin: origin.origin,
          localStorage: origin.localStorage.filter(({ name }) => allowed.has(name)),
        })),
      },
    });
    try {
      await peer.route(/:6767\b/, (route) => route.abort());
      await peer.routeWebSocket(/:6767\b/, (socket) => socket.close());
      await gotoWorkspace(peer, seed.workspaceId);
      const clone = peer.getByTestId("workspace-tab-agent_" + seed.agentId);
      await expect(clone).toBeVisible({ timeout: 15000 });
      await expect(clone.getByTestId(/^symbol-/)).toHaveCount(0);
      await expect(
        peer
          .getByTestId("sidebar-workspace-row-" + key)
          .first()
          .getByTestId("symbol-dolphin"),
      ).toBeVisible();
      await toggleAgentIcons(peer);
      await expect(clone.getByTestId("symbol-fox")).toBeVisible({ timeout: 15000 });
      await expect(
        peer
          .locator('[data-testid^="sidebar-project-row-"]')
          .filter({ hasText: basename(seed.cwd) })
          .getByTestId("symbol-owl"),
      ).toBeVisible();
      await clone.click();
      await expect(clone).toHaveText("核对 CI 耗时");
      await peer.mouse.move(600, 350);
      await peer.screenshot({ path: info.outputPath("second-client.png") });
      await clone.hover();
      await closeWorkspaceAgentTab(peer, seed.agentId);
      await expect(clone).toHaveCount(0);
      await expect(first).toBeVisible();
      expect(
        (await seed.client.fetchAgent({ agentId: seed.agentId }))?.agent.archivedAt,
      ).toBeNull();
    } finally {
      await peer.close();
    }
    await second.click({ button: "right" });
    await page.getByTestId("workspace-chat-archive").click();
    await expect(second).toHaveCount(0);
    await expect(first).toBeVisible();
    await page.getByTestId("undo-chat-archive").click();
    await expect(second).toHaveAttribute("aria-selected", "true");
    await first.click();
    await expect(current).toHaveText("核对 CI 耗时");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Open menu", exact: true }).first().click();
    await expect(row).toBeInViewport({ ratio: 0.97 });
    await expect(project).toBeInViewport({ ratio: 0.99 });
    await expect.poll(async () => (await row.boundingBox())?.x ?? -1).toBeGreaterThan(0);
    await page.screenshot({ path: info.outputPath("phone.png") });
    const more = project.locator('[data-testid^="sidebar-project-more-"]');
    await more.click();
    await expect(page.getByTestId("sidebar-project-icon")).toBeVisible();
    const backdrop = page
      .getByRole("button", { name: "Bottom sheet backdrop", exact: true })
      .last();
    await backdrop.click({ position: { x: 50, y: 85 } });
    await expect(page.getByTestId("sidebar-project-icon")).toHaveCount(0);
    await row.click();
    await expect(
      page.getByTestId("workspace-header-title").filter({ visible: true }).first(),
    ).toHaveText("核对 CI 耗时");
    await page
      .getByTestId("workspace-tab-switcher-trigger")
      .filter({ visible: true })
      .first()
      .click();
    await expect(page.getByTestId("workspace-tab-switcher-new-terminal")).toBeVisible();
    await expect(page.getByTestId("workspace-tab-switcher-new-agent")).toBeVisible();
    await page.goto("about:blank");
    expect(queueErrors).toEqual([]);
  } finally {
    await seed.cleanup();
  }
});
