import { randomUUID } from "node:crypto";
import { buildHostWorkspaceRoute } from "../../src/utils/host-routes";
import { expect, metroTest, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import {
  expectCommandCenterSublist,
  openCommandCenterWithShortcut,
} from "../support/helpers/command-center";
import { buildSeededHost } from "../support/helpers/daemon-registry";
import { startIsolatedHostDaemon } from "../support/helpers/isolated-host-daemon";
import { expectAppRoute } from "../support/helpers/route-assertions";
import { seedWorkspace } from "../support/helpers/seed-client";
import { getServerId } from "../support/helpers/server-id";
import {
  archiveWorkspaceFromSidebar,
  expectMobileAgentSidebarHidden,
  expectMobileAgentSidebarVisible,
  openMobileAgentSidebar,
  selectSidebarGrouping,
} from "../support/helpers/sidebar";
import {
  archivedHeader,
  archiveInOrder,
  expectArchivedList,
  expectResultTimesUncut,
  failArchiveLookup,
  failArchiveSearch,
  forgetArchivedWorkspaces,
  listCutOffFade,
  liveListScrollOffset,
  refuseFirstUnarchiveAndHoldSecond,
  liveRow,
  scrollLiveList,
  seedRepo,
  type SeededRepo,
  archivedResult,
} from "../support/helpers/sidebar-archived";
import { openArchivedFromPhoneMore } from "../support/helpers/phone-sidebar";
import { undoButton } from "../support/helpers/workspace-archive-undo";
import {
  archivedWorkspaceName,
  unarchiveButton,
  openArchivedListFromSearch,
  openArchivedWorkspaceFromSidebar,
  unarchiveFromArchivedScreen,
} from "../support/helpers/workspace-recovery";

test.describe("Archived workspace navigation", () => {
  test.describe.configure({ timeout: 180_000 });

  const repos: SeededRepo[] = [];

  async function seedCleanRepo(title: string): Promise<SeededRepo> {
    const repo = await seedRepo(title);
    repos.push(repo);
    await forgetArchivedWorkspaces(repo.client);
    return repo;
  }

  test.afterEach(async () => {
    for (const repo of repos.splice(0)) await repo.cleanup();
  });

  test("restores archives from search and keeps the sidebar clear through undo, reload and retry", async ({
    page,
  }) => {
    const repo = await seedCleanRepo("Still working");
    const billing = await repo.addWorkspace("Billing cleanup", { agentTitle: "Audit invoices" });
    const receipts = await repo.addWorkspace("Receipt export");
    const drafts = await repo.addWorkspace("Draft notes");
    const answerHeldUnarchive = await refuseFirstUnarchiveAndHoldSecond(page);
    await gotoAppShell(page);

    await test.step("nothing archived, no group", async () => {
      await expect(liveRow(page, repo.workspaceId)).toBeVisible({ timeout: 30_000 });
      await expect(archivedHeader(page)).toHaveCount(0);
    });

    await test.step("archiving adds no permanent group under any grouping", async () => {
      await archiveWorkspaceFromSidebar(page, billing);
      for (const grouping of ["status", "none", "project"] as const) {
        await selectSidebarGrouping(page, grouping);
        await expect(archivedHeader(page)).toHaveCount(0);
      }
    });

    await test.step("undo restores the live row and search lists the other archives newest first", async () => {
      await archiveInOrder(repo.client, [receipts]);
      await archiveWorkspaceFromSidebar(page, drafts);
      await undoButton(page).click();
      await expect(liveRow(page, drafts)).toBeVisible({ timeout: 30_000 });
      const panel = await openArchivedListFromSearch(page);
      await expectArchivedList(panel, ["Receipt export", "Billing cleanup"]);
      await expectResultTimesUncut(panel, 2);
      await archivedResult(page, receipts).click();
      await expectAppRoute(page, buildHostWorkspaceRoute(getServerId(), receipts));
      await expect(archivedWorkspaceName(page)).toHaveText("Receipt export");
      await page.reload();
      await expect(archivedWorkspaceName(page)).toHaveText("Receipt export", { timeout: 30_000 });
      await expect(archivedHeader(page)).toHaveCount(0);
    });

    await test.step("a refused restore explains why and supports retry", async () => {
      await openArchivedWorkspaceFromSidebar(page, billing);
      await unarchiveButton(page).click();
      await expect(page.getByTestId("workspace-recovery-error")).toContainText(
        "Test unarchive failure.",
      );
      await expect(unarchiveButton(page)).toContainText("Retry");
      await unarchiveButton(page).click();
      await expect(unarchiveButton(page)).toContainText("Unarchiving");
      answerHeldUnarchive();
      await expect(liveRow(page, billing)).toBeVisible({ timeout: 30_000 });
      await openArchivedWorkspaceFromSidebar(page, receipts);
      await unarchiveFromArchivedScreen(page);
      await expect(liveRow(page, receipts)).toBeVisible({ timeout: 30_000 });
      await expect(archivedHeader(page)).toHaveCount(0);
    });
  });

  test("Enter unarchives from the archived screen, never with the press that opened it", async ({
    page,
  }) => {
    const repo = await seedCleanRepo("Still working");
    const billing = await repo.addWorkspace("Billing cleanup", { agentTitle: "Audit invoices" });
    const receipts = await repo.addWorkspace("Receipt export");
    await archiveInOrder(repo.client, [billing, receipts]);
    await gotoAppShell(page);

    await test.step("the Enter that picks a search result, held, does not unarchive", async () => {
      await expect(liveRow(page, repo.workspaceId)).toBeVisible({ timeout: 30_000 });
      await openCommandCenterWithShortcut(page);
      const panel = page.getByTestId("command-center-panel");
      await panel.getByTestId("command-center-input").fill("Receipt export");
      await expectArchivedList(panel, ["Receipt export"]);
      await page.keyboard.down("Enter");
      await expect(archivedWorkspaceName(page)).toHaveText("Receipt export", { timeout: 30_000 });
      await page.keyboard.down("Enter");
      await page.keyboard.up("Enter");
      await expect(unarchiveButton(page)).toContainText("Unarchive");
      await expect(liveRow(page, receipts)).toHaveCount(0);
    });

    await test.step("the next press does", async () => {
      await page.keyboard.press("Enter");
      await expect(liveRow(page, receipts)).toBeVisible({ timeout: 30_000 });
    });

    await test.step("a focused sidebar control keeps its own Enter", async () => {
      await openArchivedWorkspaceFromSidebar(page, billing);
      await expect(archivedWorkspaceName(page)).toHaveText("Billing cleanup", { timeout: 30_000 });
      await page.getByTestId("sidebar-search").focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      await expect(page.getByTestId("sidebar-search")).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("command-center-panel")).toBeVisible();
      await expect(liveRow(page, billing)).toHaveCount(0);
    });

    await test.step("after reload Enter unarchives on the recovery screen", async () => {
      await page.reload();
      await expect(archivedWorkspaceName(page)).toHaveText("Billing cleanup", { timeout: 30_000 });
      await page.keyboard.press("Enter");
      await expect(liveRow(page, billing)).toBeVisible({ timeout: 30_000 });
    });
  });

  test("Search opens the command center's list of archived workspaces", async ({ page }) => {
    const repo = await seedCleanRepo("Still working");
    // The search also matches the seeded repo's random name, so it looks for words that name cannot spell.
    const titles = [
      "Finished otter",
      "Finished quokka",
      "Finished wombat",
      "Finished puffin",
      "Finished gecko",
      "Finished walrus",
      "Finished jackal",
      "Finished ferret",
      "Finished toucan",
    ];
    const ids: string[] = [];
    for (const title of titles) ids.push(await repo.addWorkspace(title));
    await archiveInOrder(repo.client, ids);
    const latestFirst = titles.toReversed();

    await page.setViewportSize({ width: 1280, height: 600 });
    await failArchiveSearch(page, "wombat");
    await gotoAppShell(page);
    const panel = await openArchivedListFromSearch(page);
    await expectCommandCenterSublist(panel, "Archived workspaces", "Search archived workspaces...");
    await expectArchivedList(panel, latestFirst);
    await expect(panel.getByText("Archived", { exact: true })).toHaveCount(latestFirst.length);

    await panel.getByTestId("command-center-input").fill("quokka");
    await expectArchivedList(panel, ["Finished quokka"]);

    await panel.getByTestId("command-center-input").fill("wombat");
    await expect(panel.getByTestId("command-center-search-error")).toHaveText(
      "Error: Test archive search failure.",
      { timeout: 30_000 },
    );
    await expect(panel.getByText("No matches", { exact: true })).toHaveCount(0);

    await test.step("main search says the same when the host cannot be asked", async () => {
      await page.keyboard.press("Escape");
      await expect(panel.getByTestId("command-center-tabs")).toBeVisible();
      await panel.getByTestId("command-center-input").fill("wombat");
      await expect(panel.getByTestId("command-center-search-error")).toHaveText(
        "Error: Test archive search failure.",
        { timeout: 30_000 },
      );
    });
  });

  test("a workspace without chats still opens when the host fails the archive lookup", async ({
    page,
  }) => {
    const repo = await seedCleanRepo("Still working");
    const receipts = await repo.addWorkspace("Receipt export");
    await archiveInOrder(repo.client, [receipts]);
    await failArchiveLookup(page, receipts);

    await page.goto(buildHostWorkspaceRoute(getServerId(), receipts));

    await expect(archivedWorkspaceName(page)).toHaveText("Receipt export", { timeout: 60_000 });
    await unarchiveButton(page).click();
    await expect(liveRow(page, receipts)).toBeVisible({ timeout: 30_000 });
  });

  test("a phone opens Archived from More, shows the tapped workspace, and keeps archive times whole", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const repo = await seedCleanRepo("Still working");
    const billing = await repo.addWorkspace("Billing cleanup", { agentTitle: "Audit invoices" });
    const receipts = await repo.addWorkspace("Receipt export");
    await archiveInOrder(repo.client, [billing, receipts]);
    await gotoAppShell(page);
    await openMobileAgentSidebar(page);

    await test.step("More opens the Archived list, latest first", async () => {
      const panel = await openArchivedFromPhoneMore(page);
      await expectCommandCenterSublist(
        panel,
        "Archived workspaces",
        "Search archived workspaces...",
      );
      await expectArchivedList(panel, ["Receipt export", "Billing cleanup"]);
      await expectResultTimesUncut(panel, 2);
    });

    await test.step("one with a chat", async () => {
      await archivedResult(page, billing).click();
      await expect(page.getByTestId("command-center-panel")).toBeHidden();
      await expectMobileAgentSidebarHidden(page);
      await expect(archivedWorkspaceName(page)).toHaveText("Billing cleanup", { timeout: 30_000 });
    });

    await test.step("one without", async () => {
      await openMobileAgentSidebar(page);
      await expectMobileAgentSidebarVisible(page);
      await openArchivedFromPhoneMore(page);
      await archivedResult(page, receipts).click();
      await expectMobileAgentSidebarHidden(page);
      await expect(archivedWorkspaceName(page)).toHaveText("Receipt export", { timeout: 30_000 });
    });

    await test.step("search keeps each result's time whole beside the Archived mark", async () => {
      await openMobileAgentSidebar(page);
      await page.getByTestId("sidebar-search").filter({ visible: true }).click();
      const panel = page.getByTestId("command-center-panel");
      await panel.getByTestId("command-center-input").fill("Billing");
      await expectArchivedList(panel, ["Billing cleanup"]);
      await expectResultTimesUncut(panel, 1);
    });
  });

  test("a group opened at the bottom shows its rows, and archive search keeps the scroll position", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 560 });
    const repo = await seedCleanRepo("Pinned task 1");
    await repo.client.setWorkspacePinned(repo.workspaceId, true);
    for (let index = 2; index <= 5; index += 1) {
      const pinned = await repo.addWorkspace(`Pinned task ${index}`);
      await repo.client.setWorkspacePinned(pinned, true);
    }
    const doneIds: string[] = [];
    for (let index = 1; index <= 3; index += 1) {
      doneIds.push(await repo.addWorkspace(`Done task ${index}`));
    }
    const archived = await repo.addWorkspace("Old task");
    await archiveInOrder(repo.client, [archived]);

    await gotoAppShell(page);
    await selectSidebarGrouping(page, "status");
    const done = page.getByTestId("sidebar-status-group-done");
    const lastDoneRow = page
      .getByTestId("sidebar-status-group-rows-done")
      .getByRole("button")
      .last();

    await test.step("a status group", async () => {
      await done.click();
      await expect(lastDoneRow).toHaveCount(0);
      await scrollLiveList(page, "end");
      await done.click();
      await expect(lastDoneRow).toBeInViewport({ ratio: 1 });
    });

    await test.step("looking through archives preserves the list position", async () => {
      await scrollLiveList(page, "end");
      const offset = await liveListScrollOffset(page);
      expect(offset).toBeGreaterThan(0);
      await expect(archivedHeader(page)).toHaveCount(0);
      await expect(listCutOffFade(page)).toHaveCount(0);
      const panel = await openArchivedListFromSearch(page);
      await expectArchivedList(panel, ["Old task"]);
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
      expect(await liveListScrollOffset(page)).toBe(offset);
      await expect(listCutOffFade(page)).toHaveCount(0);
    });
  });
});

metroTest("a host that cannot list archived workspaces adds no group", async ({ page }) => {
  metroTest.setTimeout(180_000);
  const daemon = await startIsolatedHostDaemon(`srv_archive_old_${randomUUID()}`, {
    publishedVersion: "0.8.0",
  });
  try {
    const seeded = await seedWorkspace({ repoPrefix: "sidebar-archived-old-", port: daemon.port });
    try {
      const second = await seeded.client.createWorkspace({
        source: { kind: "directory", path: seeded.repoPath, projectId: seeded.projectId },
        title: "Archived on an old host",
      });
      await archiveInOrder(seeded.client, [second.workspace!.id]);
      const host = buildSeededHost({
        serverId: daemon.serverId,
        endpoint: `127.0.0.1:${daemon.port}`,
        nowIso: new Date().toISOString(),
      });
      await page.addInitScript((seededHost) => {
        localStorage.setItem("@paseo:e2e", "1");
        localStorage.setItem("@paseo:daemon-registry", JSON.stringify([seededHost]));
      }, host);
      await page.goto(buildHostWorkspaceRoute(daemon.serverId, seeded.workspaceId));

      const row = page.getByTestId(
        `sidebar-workspace-row-${daemon.serverId}:${seeded.workspaceId}`,
      );
      await expect(row).toBeVisible({ timeout: 60_000 });
      await row.click();
      await expect(row).toHaveAttribute("aria-selected", "true");
      await expect(archivedHeader(page)).toHaveCount(0);
    } finally {
      await seeded.cleanup();
    }
  } finally {
    await daemon.close();
  }
});
