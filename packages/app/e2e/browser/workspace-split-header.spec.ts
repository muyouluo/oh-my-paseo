import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "../support/fixtures";
import { runWorkspaceActionFromCommandCenter } from "../support/helpers/command-center-workspace-actions";
import { clickNewChat, gotoWorkspace } from "../support/helpers/launcher";
import { seedWorkspace, type SeededWorkspace } from "../support/helpers/seed-client";
import { waitForWorkspaceTabsVisible } from "../support/helpers/workspace-tabs";
import { expectComposerDraft, fillComposerDraft } from "../support/helpers/composer";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";

function visible(page: Page, testId: string): Locator {
  return page.getByTestId(testId).filter({ visible: true });
}

function panes(page: Page): Locator {
  return page.locator('[data-testid^="workspace-pane-"]').filter({ visible: true });
}

function splitDividers(page: Page): Locator {
  return visible(page, "workspace-split-resize-handle");
}

async function openSplitWorkspace(
  page: Page,
  repoPrefix: string,
  split: "Split pane right" | "Split pane down",
): Promise<SeededWorkspace> {
  await page.setViewportSize({ width: 1600, height: 900 });
  const workspace = await seedWorkspace({ repoPrefix });
  await gotoWorkspace(page, workspace.workspaceId);
  await waitForWorkspaceTabsVisible(page);
  await clickNewChat(page);
  await expect(visible(page, "workspace-header-title")).toHaveCount(1);
  await runWorkspaceActionFromCommandCenter(page, split);
  await expect(splitDividers(page)).toHaveCount(1);
  await expect(panes(page)).toHaveCount(2);
  return workspace;
}

async function expectOneSharedWorkspaceHeader(page: Page): Promise<void> {
  await expect(visible(page, "workspace-header-title")).toHaveCount(1);
  await expect(visible(page, "workspace-header-menu-trigger")).toHaveCount(1);
  await expect(panes(page).getByTestId("workspace-header-title")).toHaveCount(0);
  await expect(panes(page).getByTestId("workspace-header-menu-trigger")).toHaveCount(0);
}

/** The tab counter belongs to the single-pane layout: split panes always show their rails. */
async function expectPanesKeepTabRails(page: Page): Promise<void> {
  for (const pane of await panes(page).all()) {
    await expect(pane.getByTestId("workspace-tabs-row")).toBeVisible();
  }
  await expect(visible(page, "workspace-tab-switcher-trigger")).toHaveCount(0);
}

async function dragDivider(divider: Locator, deltaX: number): Promise<void> {
  const page = divider.page();
  const box = await divider.boundingBox();
  if (!box) throw new Error("Divider has no bounding box");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + deltaX, y, { steps: 8 });
  await page.mouse.up();
}

test("a single chat keeps its title, menu and draft through resizing and focus mode", async ({
  page,
}) => {
  const title =
    "Check a long title while moving between the editor, file panel and this conversation";
  const agent = await seedMockAgentWorkspace({ repoPrefix: "workbench-header-", title });
  try {
    await page.setViewportSize({ width: 1440, height: 820 });
    await openAgentRoute(page, agent);
    const draft = "Leave this on the current device.";
    const tab = visible(page, "workspace-inline-tab");
    const menu = visible(page, "workspace-header-menu-trigger");
    await expect(tab).toContainText(title);
    await fillComposerDraft(page, draft);
    await visible(page, "workspace-new-tab-button").click();
    await expect(visible(page, "workspace-new-tab-menu-agent")).toHaveCount(0);
    await expect(visible(page, "workspace-new-tab-menu-terminal")).toContainText("New terminal");
    // The embedded browser is only available in the desktop app.
    await expect(visible(page, "workspace-new-tab-menu-browser")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(visible(page, "workspace-new-tab-menu")).toHaveCount(0);
    for (const width of [930, 1050, 1440]) {
      await page.setViewportSize({ width, height: 820 });
      await expect(tab).toBeVisible();
      await expect(visible(page, "workspace-header-title")).toHaveCount(1);
      const selected = tab.getByTestId("workspace-current-conversation");
      await expect(tab.locator('[data-testid^="workspace-tab-agent_"]')).toHaveCount(0);
      await expect(selected).toHaveAccessibleName(title);
      await expect(menu).toBeVisible();
      await expect(tab.getByTestId("workspace-new-tab-button")).toBeVisible();
      await menu.click();
      await expect(visible(page, "workspace-header-copy-path")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(visible(page, "workspace-header-menu")).toHaveCount(0);
      await expectComposerDraft(page, draft);
    }
    await visible(page, "workspace-explorer-toggle").click();
    await expect(visible(page, "workspace-explorer-sidebar")).toBeVisible();
    const tools = visible(page, "workspace-tools-button");
    if (await tools.isVisible()) await tools.click();
    await visible(page, "workspace-enter-focus-mode").click();
    await expect(visible(page, "workspace-explorer-sidebar")).toHaveCount(0);
    await expectComposerDraft(page, draft);
    await visible(page, "workspace-exit-focus-mode").click();
    await expect(visible(page, "workspace-explorer-sidebar")).toBeVisible();
    await expect(tab).toContainText(title);
    await expectComposerDraft(page, draft);
  } finally {
    await agent.cleanup();
  }
});

test.describe("Workspace header with split panes", () => {
  test("side-by-side panes share a header through resizing and closing", async ({ page }) => {
    const workspace = await openSplitWorkspace(page, "split-header-wide-", "Split pane right");
    try {
      await test.step("Wide panes share a header and keep their tab rails", async () => {
        await expectOneSharedWorkspaceHeader(page);
        await expectPanesKeepTabRails(page);
      });

      await test.step("A narrow pane keeps its rail beside a wide pane", async () => {
        await dragDivider(splitDividers(page), -300);
        const [left, right] = await panes(page).all();
        const leftBox = await left.boundingBox();
        const rightBox = await right.boundingBox();
        expect(leftBox!.width).toBeLessThan(500);
        expect(rightBox!.width).toBeGreaterThan(500);
        await expectPanesKeepTabRails(page);
        await expectOneSharedWorkspaceHeader(page);
      });

      await test.step("A narrow viewport keeps the shared header and both rails", async () => {
        await dragDivider(splitDividers(page), 300);
        await page.setViewportSize({ width: 760, height: 900 });
        await expectPanesKeepTabRails(page);
        await expectOneSharedWorkspaceHeader(page);
      });

      await test.step("Closing the split restores the compact single-pane header", async () => {
        await page.setViewportSize({ width: 1600, height: 900 });
        const [, emptyPane] = await panes(page).all();
        const emptyPaneRail = emptyPane.getByTestId("workspace-tabs-row");
        await emptyPaneRail.locator('[data-testid^="workspace-tab-"]').first().hover();
        await emptyPaneRail.locator('[data-testid*="-close-"]').first().click();
        await expect(splitDividers(page)).toHaveCount(0);
        await expect(visible(page, "workspace-header-title")).toHaveCount(1);
        await page.setViewportSize({ width: 760, height: 900 });
        await expect(visible(page, "workspace-tabs-row")).toHaveCount(0);
        await expect(visible(page, "workspace-tab-switcher-trigger")).toHaveCount(1);
        await expect(visible(page, "workspace-header-title")).toHaveCount(1);
      });
    } finally {
      await workspace.cleanup();
    }
  });

  test("stacked panes share one header", async ({ page }) => {
    const workspace = await openSplitWorkspace(page, "split-header-stacked-", "Split pane down");
    try {
      await expectOneSharedWorkspaceHeader(page);
      await expectPanesKeepTabRails(page);
    } finally {
      await workspace.cleanup();
    }
  });
});
