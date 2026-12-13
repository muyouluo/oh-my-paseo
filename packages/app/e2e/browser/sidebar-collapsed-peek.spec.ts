import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures";
import { openAgentRoute } from "../support/helpers/mock-agent";
import { seedWorkspace } from "../support/helpers/seed-client";
import { getServerId } from "../support/helpers/server-id";
import { openWorkspaceSidebarKebab, selectSidebarGrouping } from "../support/helpers/sidebar";
import {
  expectOpenRowShownOnce,
  expectSidebarSection,
  sidebarRow,
  toggleProjectGroup,
  toggleSidebarSection,
  toggleStatusGroup,
} from "../support/helpers/sidebar-sections";

function waitingCount(page: Page, workspaceId: string) {
  return page.getByTestId(`sidebar-workspace-waiting-count-${getServerId()}:${workspaceId}`);
}

/** Expanding restores the live indicators and the row menu. */
async function expectRestoredRow(page: Page, workspaceId: string): Promise<void> {
  await expect(waitingCount(page, workspaceId)).toHaveText("1");
  await expect(waitingCount(page, workspaceId).getByTestId("status-waiting-ring")).toBeVisible();
  const serverId = await openWorkspaceSidebarKebab(page, workspaceId);
  await expect(
    page.getByTestId(`sidebar-workspace-menu-pin-${serverId}:${workspaceId}`),
  ).toBeVisible();
  await page.keyboard.press("Escape");
}

test.describe("Collapsed sidebar containers", () => {
  test.describe.configure({ timeout: 180_000 });

  test("hide all descendants without closing the current workspace", async ({ page }) => {
    const subject = await seedWorkspace({ repoPrefix: "collapsed-peek-", title: "Peek subject" });
    // Waits on a long background command, so its row carries the waiting mark and count.
    const agent = await subject.client.createAgent({
      provider: "mock",
      cwd: subject.repoPath,
      workspaceId: subject.workspaceId,
      title: "Peek agent",
      modeId: "load-test",
      model: "e2e-fast-stream",
      initialPrompt: "Please start a background shell command for 170000ms.",
    });
    const neighbour = await subject.client.createWorkspace({
      source: { kind: "directory", path: subject.repoPath, projectId: subject.projectId },
      title: "Peek neighbour",
    });
    const neighbourId = neighbour.workspace!.id;
    const pinned = await seedWorkspace({ repoPrefix: "collapsed-peek-pinned-", title: "Pinned" });
    await pinned.client.setWorkspacePinned(pinned.workspaceId, true);
    const projectKey = subject.projectKey;

    try {
      await openAgentRoute(page, { workspaceId: subject.workspaceId, agentId: agent.id });
      await expect(
        sidebarRow(page, subject.workspaceId).getByTestId("workspace-status-indicator-waiting"),
      ).toBeVisible({ timeout: 30_000 });

      const route = page.url();
      const expectFolded = async () => {
        await expect(sidebarRow(page, subject.workspaceId)).toHaveCount(0);
        await expect(page.getByTestId("sidebar-open-chats")).toHaveCount(0);
        await expect(page).toHaveURL(route);
      };
      await test.step("the current row and its siblings fold without navigating away", async () => {
        await toggleProjectGroup(page, projectKey);
        await expectFolded();
        await expect(sidebarRow(page, neighbourId)).toHaveCount(0);
        await toggleProjectGroup(page, projectKey);
        await expect(sidebarRow(page, neighbourId)).toBeVisible();
        await expectOpenRowShownOnce(page, subject.workspaceId);
        await expectRestoredRow(page, subject.workspaceId);
      });

      await test.step("the section respects the project's fold when reopened", async () => {
        await toggleSidebarSection(page, "workspaces");
        await expectSidebarSection(page, "workspaces", "closed");
        await expectFolded();
        await expect(sidebarRow(page, neighbourId)).toHaveCount(0);
        await toggleSidebarSection(page, "workspaces");
        await expectOpenRowShownOnce(page, subject.workspaceId);
        await toggleProjectGroup(page, projectKey);
        await toggleSidebarSection(page, "workspaces");
        await expectFolded();
        await toggleSidebarSection(page, "workspaces");
        await expectFolded();
        await expect(sidebarRow(page, neighbourId)).toHaveCount(0);
        await toggleProjectGroup(page, projectKey);
        await expect(sidebarRow(page, neighbourId)).toBeVisible();
      });

      await test.step("a status group's indented rows fold with their heading", async () => {
        await selectSidebarGrouping(page, "status");
        const header = page.getByTestId("sidebar-status-group-waiting");
        const row = sidebarRow(page, subject.workspaceId);
        await expect(row.getByTestId("sidebar-workspace-project")).toHaveText(
          subject.projectDisplayName,
        );
        await expect(row.getByTestId("workspace-status-indicator-waiting")).toBeVisible();
        expect((await row.boundingBox())!.x).toBeGreaterThan((await header.boundingBox())!.x);
        await toggleStatusGroup(page, "waiting");
        await expectFolded();
        await expect(sidebarRow(page, neighbourId)).toBeVisible();
        await toggleSidebarSection(page, "workspaces");
        await expectFolded();
        await expect(sidebarRow(page, neighbourId)).toHaveCount(0);
        await toggleSidebarSection(page, "workspaces");
        await expectFolded();
        await toggleStatusGroup(page, "waiting");
        await expectOpenRowShownOnce(page, subject.workspaceId);
        await expectRestoredRow(page, subject.workspaceId);
      });

      await test.step("the flat list hides all rows too", async () => {
        await selectSidebarGrouping(page, "none");
        await toggleSidebarSection(page, "workspaces");
        await expectFolded();
        await expect(sidebarRow(page, neighbourId)).toHaveCount(0);
        await toggleSidebarSection(page, "workspaces");
        await expectOpenRowShownOnce(page, subject.workspaceId);
        await selectSidebarGrouping(page, "project");
      });

      await test.step("Pinned hides the selection and recovers it on expand", async () => {
        await sidebarRow(page, pinned.workspaceId).click();
        await expectOpenRowShownOnce(page, pinned.workspaceId);
        const pinnedRoute = page.url();
        await toggleSidebarSection(page, "pinned");
        await expectSidebarSection(page, "pinned", "closed");
        await expect(sidebarRow(page, pinned.workspaceId)).toHaveCount(0);
        await expect(page).toHaveURL(pinnedRoute);
        await toggleSidebarSection(page, "pinned");
        await expectOpenRowShownOnce(page, pinned.workspaceId);
        await sidebarRow(page, subject.workspaceId).click();
        await expect(page).toHaveURL(route);
      });

      await test.step("a reload preserves the folded section and current route", async () => {
        await toggleSidebarSection(page, "workspaces");
        await page.reload();
        await expectSidebarSection(page, "workspaces", "closed");
        await expectFolded();
        await expect(sidebarRow(page, neighbourId)).toHaveCount(0);
        await toggleSidebarSection(page, "workspaces");
        await expect(sidebarRow(page, neighbourId)).toBeVisible();
        await expectOpenRowShownOnce(page, subject.workspaceId);
      });
    } finally {
      await pinned.cleanup();
      await subject.cleanup();
    }
  });
});
