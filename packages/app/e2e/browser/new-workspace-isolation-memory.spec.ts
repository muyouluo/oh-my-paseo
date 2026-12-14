import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import {
  archiveLocalWorkspaceFromDaemon,
  archiveWorkspaceFromDaemon,
  assertNewWorkspaceSidebarAndHeader,
  connectNewWorkspaceDaemonClient,
  expectWorkspaceIsolationSelected,
  openNewWorkspaceComposer,
  openProjectViaDaemon,
  openStartingRefPicker,
  selectBranchInPicker,
  submitNewWorkspaceEmpty,
} from "../support/helpers/new-workspace";
import { expectNoTruncation } from "../support/helpers/no-truncation";
import { createTempGitRepo } from "../support/helpers/workspace";
import { getServerId } from "../support/helpers/server-id";
import { waitForSidebarHydration } from "../support/helpers/workspace-ui";

// Regression for "the local / worktree selection in the new workspace is not
// remembered." The isolation choice persists in the create-form preferences
// (FormPreferences.isolation), so it must survive the create→reopen remount:
// creating a worktree workspace navigates away from /new and unmounts it, and
// reopening New Workspace has to still show "New worktree".
test.describe("New workspace isolation memory", () => {
  let client: Awaited<ReturnType<typeof connectNewWorkspaceDaemonClient>>;
  const localWorkspaceIds = new Set<string>();
  const createdWorktreeDirectories = new Set<string>();

  test.describe.configure({ timeout: 240_000 });

  test.beforeEach(async () => {
    client = await connectNewWorkspaceDaemonClient();
  });

  test.afterEach(async () => {
    if (client) {
      for (const workspaceDirectory of createdWorktreeDirectories) {
        await archiveWorkspaceFromDaemon(client, workspaceDirectory).catch(() => undefined);
      }
      for (const workspaceId of localWorkspaceIds) {
        await archiveLocalWorkspaceFromDaemon(client, workspaceId).catch(() => undefined);
      }
    }
    createdWorktreeDirectories.clear();
    localWorkspaceIds.clear();
    await client?.close().catch(() => undefined);
  });

  test("names a local workspace at creation and keeps its branch in the menu", async ({
    page,
  }, info) => {
    const serverId = getServerId();
    const repo = await createTempGitRepo("named-workspace-", { branches: ["main"] });
    try {
      const project = await openProjectViaDaemon(client, repo.path);
      localWorkspaceIds.add(project.workspaceId);
      await gotoAppShell(page);
      await waitForSidebarHydration(page);
      await openNewWorkspaceComposer(page, project);
      await page.getByTestId("new-workspace-name-toggle").click();
      const name = page.getByTestId("new-workspace-name");
      await expect(name).toHaveValue("");
      await name.fill("  首页改版  ");
      await name.press("Enter");
      await expect(page.getByRole("textbox", { name: "Message agent..." })).toBeFocused();
      await page.screenshot({ path: info.outputPath("workspace-name.png") });
      await submitNewWorkspaceEmpty(page);
      const created = await assertNewWorkspaceSidebarAndHeader(page, {
        serverId,
        client,
        previousWorkspaceId: project.workspaceId,
        projectDisplayName: project.projectDisplayName,
      });
      localWorkspaceIds.add(created.workspaceId);
      expect(created.workspaceName).toBe("首页改版");
      await expect(
        page.getByTestId(`sidebar-workspace-row-${serverId}:${created.workspaceId}`),
      ).toContainText("首页改版");
      await expect(
        page.getByTestId("workspace-header-branch").filter({ visible: true }),
      ).toHaveText("main");
      await page.getByTestId("workspace-header-menu-trigger").filter({ visible: true }).click();
      await expect(page.getByTestId("workspace-header-menu")).toContainText("main");
      await expect(page.getByTestId("workspace-header-copy-branch-name")).toBeVisible();
      await page.getByTestId("workspace-header-copy-branch-name").hover();
      await page.screenshot({ path: info.outputPath("workspace-menu.png") });
      await page.keyboard.press("Escape");
      await openNewWorkspaceComposer(page, project);
      await expect(name).toHaveCount(0);
      await page.getByTestId("new-workspace-name-toggle").click();
      await expect(name).toHaveValue("");
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(name).toBeInViewport();
      await page.screenshot({ path: info.outputPath("workspace-phone.png") });
      await name.fill("   ");
      await submitNewWorkspaceEmpty(page);
      const automatic = await assertNewWorkspaceSidebarAndHeader(page, {
        serverId,
        client,
        previousWorkspaceId: created.workspaceId,
        projectDisplayName: project.projectDisplayName,
        assertSidebarRow: false,
        assertHeader: false,
      });
      localWorkspaceIds.add(automatic.workspaceId);
      expect(automatic.workspaceName.trim()).not.toBe("");
      expect(automatic.workspaceName).not.toBe("首页改版");
    } finally {
      await repo.cleanup();
    }
  });

  test("remembers the worktree isolation choice after creating a workspace", async ({ page }) => {
    const serverId = getServerId();
    const tempRepo = await createTempGitRepo("isolation-memory-", { branches: ["main", "dev"] });

    try {
      const openedProject = await openProjectViaDaemon(client, tempRepo.path);
      localWorkspaceIds.add(openedProject.workspaceId);

      await gotoAppShell(page);
      await waitForSidebarHydration(page);

      // First visit: the screen opens on Local, switch it to New worktree and create.
      await openNewWorkspaceComposer(page, {
        projectKey: openedProject.projectKey,
        projectDisplayName: openedProject.projectDisplayName,
      });
      await expectWorkspaceIsolationSelected(page, "local");
      await page.getByTestId("new-workspace-name-toggle").click();
      const name = page.getByTestId("new-workspace-name");
      await name.fill("Release review");
      await page.getByTestId("workspace-create-isolation-trigger").click();
      const isolationPopup = page.getByTestId("combobox-desktop-container").last();
      await expect(isolationPopup).toBeVisible({ timeout: 30_000 });
      await expectNoTruncation(isolationPopup);
      await page.getByTestId("workspace-create-isolation-worktree").click();
      await expectWorkspaceIsolationSelected(page, "worktree");

      await openStartingRefPicker(page);
      await selectBranchInPicker(page, "dev");

      const createButton = page
        .getByTestId("message-input-root")
        .getByRole("button", { name: "Create" });
      await expect(createButton).toBeVisible({ timeout: 30_000 });
      await createButton.click();

      const createdWorkspace = await assertNewWorkspaceSidebarAndHeader(page, {
        serverId,
        client,
        previousWorkspaceId: openedProject.workspaceId,
        projectDisplayName: openedProject.projectDisplayName,
      });
      createdWorktreeDirectories.add(createdWorkspace.workspaceDirectory);
      expect(createdWorkspace.workspaceName).toBe("Release review");

      // Second visit (fresh mount of /new): the worktree choice must stick.
      await openNewWorkspaceComposer(page, {
        projectKey: openedProject.projectKey,
        projectDisplayName: openedProject.projectDisplayName,
      });
      await expectWorkspaceIsolationSelected(page, "worktree");
      await expect(name).toHaveCount(0);
      await page.getByTestId("new-workspace-name-toggle").click();
      await expect(name).toHaveValue("");
    } finally {
      await tempRepo.cleanup();
    }
  });
});
