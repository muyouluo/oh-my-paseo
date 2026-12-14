import { seedSubagent } from "../support/helpers/subagents";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createMockIdleAgent, archiveAgentFromDaemon } from "../support/helpers/archive-tab";
import { test, expect, type Page } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { delayBrowserAgentCreatedStatus } from "../support/helpers/new-workspace";
import { expectComposerVisible, submitMessageWithButton } from "../support/helpers/composer";
import { openCommandCenterWithShortcut } from "../support/helpers/command-center";
import { gotoWorkspace, clickNewTerminal, expectAgentTabActive } from "../support/helpers/launcher";
import { seedWorkspace, type SeededWorkspace } from "../support/helpers/seed-client";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import { getServerId } from "../support/helpers/server-id";
import { projectEquivalenceViewKey } from "../support/helpers/project-view-key";
import { selectSidebarStatusGrouping } from "../support/helpers/sidebar";
import { waitForSidebarHydration } from "../support/helpers/workspace-ui";

// Each workspace owns its conversation fold. Terminals stay in the main tab bar.

function workspaceRow(page: Page, workspaceId: string) {
  return page.getByTestId(`sidebar-workspace-row-${getServerId()}:${workspaceId}`);
}

function projectRow(page: Page, projectKey: string) {
  return page.getByTestId(`sidebar-project-row-${projectEquivalenceViewKey(projectKey)}`);
}

function projectNewWorktreeIcon(page: Page, projectKey: string) {
  return page.getByTestId(`sidebar-project-new-worktree-${projectEquivalenceViewKey(projectKey)}`);
}

async function seedSecondWorkspace(seeded: SeededWorkspace, title: string): Promise<string> {
  const created = await seeded.client.createWorkspace({
    source: { kind: "directory", path: seeded.repoPath, projectId: seeded.projectId },
    title,
  });
  if (!created.workspace) {
    throw new Error(created.error ?? `Failed to create second workspace for ${seeded.projectId}`);
  }
  return created.workspace.id;
}

test.describe("Model B sidebar shape", () => {
  test.describe.configure({ timeout: 180_000 });

  test("only project rows create workspaces while the workspace menu creates a chat", async ({
    page,
  }) => {
    const gitProject = await seedWorkspace({ repoPrefix: "model-b-git-" });
    const nonGitProject = await seedWorkspace({ repoPrefix: "model-b-nongit-", git: false });

    try {
      const gitSecondId = await seedSecondWorkspace(gitProject, "Git second");
      const nonGitSecondId = await seedSecondWorkspace(nonGitProject, "Non-git second");

      await gotoAppShell(page);
      await waitForSidebarHydration(page);

      // Both projects are expandable parents — the non-git one is NOT flattened
      // into a bare workspace link.
      await expect(projectRow(page, gitProject.projectKey)).toBeVisible({ timeout: 30_000 });
      await expect(projectRow(page, nonGitProject.projectKey)).toBeVisible({ timeout: 30_000 });

      // Each parent shows both of its workspace rows underneath.
      await expect(workspaceRow(page, gitProject.workspaceId)).toBeVisible({ timeout: 30_000 });
      await expect(workspaceRow(page, gitSecondId)).toBeVisible({ timeout: 30_000 });
      await expect(workspaceRow(page, nonGitProject.workspaceId)).toBeVisible({ timeout: 30_000 });
      await expect(workspaceRow(page, nonGitSecondId)).toBeVisible({ timeout: 30_000 });

      await projectRow(page, gitProject.projectKey).hover();
      await expect(
        page.getByTestId(
          "sidebar-project-add-workspace-" + projectEquivalenceViewKey(gitProject.projectKey),
        ),
      ).toBeVisible();
      await expect(projectNewWorktreeIcon(page, gitProject.projectKey)).toHaveCount(0);
      await projectRow(page, gitProject.projectKey).click({ button: "right" });
      await expect(projectNewWorktreeIcon(page, gitProject.projectKey)).toBeVisible({
        timeout: 30_000,
      });
      await page.keyboard.press("Escape");
      await projectRow(page, nonGitProject.projectKey).click({ button: "right" });
      await expect(projectNewWorktreeIcon(page, nonGitProject.projectKey)).toBeVisible({
        timeout: 30_000,
      });

      await page.keyboard.press("Escape");
      await workspaceRow(page, gitSecondId).click({ button: "right" });
      await expect(
        page.getByTestId(`sidebar-workspace-menu-new-workspace-${getServerId()}:${gitSecondId}`),
      ).toHaveCount(0);
      await page
        .getByTestId(`sidebar-workspace-menu-new-chat-${getServerId()}:${gitSecondId}`)
        .click();
      await expectComposerVisible(page);
      await expect(
        page.locator('[data-testid^="sidebar-chat-draft_"][aria-selected="true"]'),
      ).toHaveCount(1);
      expect(page.url()).toContain(gitSecondId);
      await expect(page.getByTestId("sidebar-global-new-workspace")).toHaveCount(0);
    } finally {
      await gitProject.cleanup();
      await nonGitProject.cleanup();
    }
  });

  test("record deletion confirms the exact workspace and keeps a sibling on the same path", async ({
    page,
  }) => {
    const seeded = await seedWorkspace({ repoPrefix: "sidebar-records-" });
    const { client, repoPath: cwd, workspaceId } = seeded;
    try {
      const sibling = await seedSecondWorkspace(seeded, "Keep me");
      const safefile = join(cwd, "keep.txt");
      await writeFile(safefile, "untouched");
      const retained = await createMockIdleAgent(client, {
        cwd,
        workspaceId: sibling,
        title: "Keep this chat",
      });
      const a = await createMockIdleAgent(client, { cwd, workspaceId, title: "One active" });
      const b = await createMockIdleAgent(client, { cwd, workspaceId, title: "One archived" });
      await archiveAgentFromDaemon(client, b.id);
      await openAgentRoute(page, { workspaceId, agentId: a.id });
      await expectAgentTabActive(page, a.id);
      const row = workspaceRow(page, workspaceId);
      const remove = page.getByTestId(
        "sidebar-workspace-menu-delete-" + getServerId() + ":" + workspaceId,
      );
      const messages: string[] = [];
      page.on("dialog", async (d) => {
        messages.push(d.message());
        if (messages.length === 1) await d.dismiss();
        else await d.accept();
      });
      await row.click({ button: "right" });
      await remove.click();
      await expect.poll(() => messages.length).toBe(1);
      expect(messages[0]).toContain("(2)");
      await expect(row).toBeVisible();
      await row.click({ button: "right" });
      await remove.click();
      await expect(row).toHaveCount(0);
      await expect(workspaceRow(page, sibling)).toBeVisible();
      const history = (await client.fetchAgentHistory({ page: { limit: 200 } })).entries.map(
        (e) => e.agent.id,
      );
      expect(history).toContain(retained.id);
      expect(history).not.toContain(a.id);
      expect(history).not.toContain(b.id);
      expect(await readFile(safefile, "utf8")).toBe("untouched");
      await page.reload();
      await expect(workspaceRow(page, sibling)).toBeVisible();
      await expect(row).toHaveCount(0);
    } finally {
      await seeded.cleanup();
    }
  });

  test("the archive bin restores chats, deletes archived workspaces and removes a single active chat", async ({
    page,
  }, info) => {
    const seeded = await seedWorkspace({ repoPrefix: "sidebar-bin-" });
    const { client, repoPath: cwd, workspaceId } = seeded;
    try {
      const sibling = await seedSecondWorkspace(seeded, "Retired workspace");
      const a = await createMockIdleAgent(client, { cwd, workspaceId, title: "Keep active" });
      const b = await createMockIdleAgent(client, { cwd, workspaceId, title: "Bring back" });
      const c = await createMockIdleAgent(client, {
        cwd,
        workspaceId: sibling,
        title: "Retired chat",
      });
      await archiveAgentFromDaemon(client, b.id);
      await client.archiveWorkspace(sibling);
      await openAgentRoute(page, { workspaceId, agentId: a.id });
      await expectAgentTabActive(page, a.id);
      page.on("dialog", async (dialog) => {
        await dialog.accept();
      });
      await page.getByTestId("sidebar-archive-bin").click();
      const restore = page.getByTestId("archive-restore-" + b.id);
      await expect(restore).toBeVisible();
      await expect(page.getByTestId("archive-item-" + c.id)).toHaveCount(0);
      await page.screenshot({ path: info.outputPath("archive-bin.png") });
      await restore.click();
      await expect(restore).toHaveCount(0);
      await page.getByTestId("archive-workspaces").click();
      const destroy = page.getByTestId("archive-delete-" + sibling);
      await destroy.click();
      await expect(destroy).toHaveCount(0);
      await page.keyboard.press("Escape");
      const chat = page.getByTestId("sidebar-chat-agent_" + b.id);
      await chat.click({ button: "right" });
      await page.getByTestId("sidebar-delete-chat").click();
      await expect(chat).toHaveCount(0);
      await expect(page.getByTestId("sidebar-chat-agent_" + a.id)).toBeVisible();
      const history = (await client.fetchAgentHistory({ page: { limit: 200 } })).entries.map(
        (e) => e.agent.id,
      );
      expect(history).toContain(a.id);
      expect(history).not.toContain(b.id);
      expect(history).not.toContain(c.id);
    } finally {
      await seeded.cleanup();
    }
  });

  test("a deletion preview cannot cross workspace boundaries or erase newly started chats", async () => {
    const seeded = await seedWorkspace({ repoPrefix: "sidebar-delete-gate-" });
    const { client, repoPath: cwd, workspaceId } = seeded;
    try {
      const sibling = await seedSecondWorkspace(seeded, "Other");
      const target = { kind: "workspace" } as const;
      const preview = await client.deleteWorkspaceRecords({ workspaceId, target, revision: null });
      expect(preview.revision).toBeTruthy();
      const agent = await createMockIdleAgent(client, {
        workspaceId,
        cwd,
        title: "Added after the preview",
      });
      const stale = await client.deleteWorkspaceRecords({
        workspaceId,
        target,
        revision: preview.revision,
      });
      expect(stale.error).toBe("changed");
      const chat = { kind: "chat", agentId: agent.id } as const;
      expect(
        (
          await client.deleteWorkspaceRecords({
            workspaceId: sibling,
            target: chat,
            revision: null,
          })
        ).error,
      ).toBe("changed");
      const next = await client.deleteWorkspaceRecords({ workspaceId, target, revision: null });
      expect(next.count).toBe(1);
      const busy = await client.createAgent({
        provider: "mock",
        workspaceId,
        cwd,
        modeId: "load-test",
        model: "one-minute-stream",
        initialPrompt: "stay busy",
      });
      await client.waitForAgentUpsert(busy.id, (s) => s.status === "running", 15000);
      expect(
        (await client.deleteWorkspaceRecords({ workspaceId, target, revision: next.revision }))
          .error,
      ).toBe("busy");
      expect((await client.fetchAgent({ agentId: agent.id }))?.agent.id).toBe(agent.id);
    } finally {
      await seeded.cleanup();
    }
  });

  test("deleting an archived parent keeps its independently saved child accessible", async ({
    page,
  }) => {
    const seeded = await seedWorkspace({ repoPrefix: "sidebar-child-" });
    const { client, repoPath: cwd, workspaceId } = seeded;
    try {
      const parent = await createMockIdleAgent(client, {
        workspaceId,
        cwd,
        title: "Archived parent",
      });
      const child = await seedSubagent(seeded, { parentId: parent.id, title: "Retained child" });
      await client.waitForAgentUpsert(child.id, (a) => a.status === "idle", 15000);
      await archiveAgentFromDaemon(client, parent.id);
      await gotoAppShell(page);
      await waitForSidebarHydration(page);
      await page.getByTestId("sidebar-archive-bin").click();
      const remove = page.getByTestId("archive-delete-" + parent.id);
      await expect(remove).toBeVisible();
      await expect(page.getByTestId("archive-item-" + child.id)).toHaveCount(0);
      page.once("dialog", (d) => d.accept());
      await remove.click();
      await expect(remove).toHaveCount(0);
      await expect(page.getByTestId("archive-item-" + child.id)).toBeVisible();
    } finally {
      await seeded.cleanup();
    }
  });

  test("phone sidebar opens the archive bin and restores a workspace", async ({ page }, info) => {
    const seeded = await seedWorkspace({ repoPrefix: "sidebar-phone-" });
    const { client, workspaceId } = seeded;
    try {
      const sibling = await seedSecondWorkspace(seeded, "Return on phone");
      await client.archiveWorkspace(sibling);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(buildHostWorkspaceRoute(getServerId(), workspaceId));
      await page.getByRole("button", { name: "Open menu", exact: true }).first().click();
      await expect(page.getByTestId("sidebar-floating-controls")).toBeVisible();
      await page.screenshot({ path: info.outputPath("phone-sidebar.png") });
      await page.getByTestId("sidebar-archive-bin").click();
      await page.getByTestId("archive-workspaces").click();
      const restore = page.getByTestId("archive-restore-" + sibling);
      await expect(restore).toBeVisible();
      await page.screenshot({ path: info.outputPath("phone-bin.png") });
      await restore.click();
      await expect(restore).toHaveCount(0);
      await expect
        .poll(async () => (await client.fetchWorkspaces()).entries)
        .toContainEqual(expect.objectContaining({ id: sibling }));
    } finally {
      await seeded.cleanup();
    }
  });

  test("the plus on an inactive workspace opens its own draft and leaves the original chat intact", async ({
    page,
  }, info) => {
    const origin = await seedMockAgentWorkspace({
      repoPrefix: "sidebar-source-",
      title: "Current conversation",
    });
    const other = await seedWorkspace({
      repoPrefix: "sidebar-target-",
      title: "Separate workspace",
    });
    try {
      await openAgentRoute(page, origin);
      await expectAgentTabActive(page, origin.agentId);
      const plus = page.getByTestId(`sidebar-new-chat-${getServerId()}:${other.workspaceId}`);
      const target = workspaceRow(page, other.workspaceId);
      await page.mouse.move(0, 0);
      await expect(target).toBeVisible();
      await expect(plus).toHaveCount(0);
      await target.hover();
      await expect(plus).toBeVisible();
      await plus.hover();
      await expect(plus).toBeVisible();
      await plus.click();
      const selectedDraft = page.locator(
        '[data-testid^="sidebar-chat-draft_"][aria-selected="true"]',
      );
      await expect(selectedDraft).toHaveCount(1);
      await expect(workspaceRow(page, other.workspaceId)).toHaveAttribute("aria-selected", "false");
      await expectComposerVisible(page);
      await expect(page.locator('[data-testid^="workspace-tab-draft_"]')).toHaveCount(0);
      await page.getByTestId("sidebar-chat-agent_" + origin.agentId).click();
      await expectAgentTabActive(page, origin.agentId);
      await workspaceRow(page, origin.workspaceId).hover();
      await page.getByTestId(`sidebar-new-chat-${getServerId()}:${origin.workspaceId}`).click();
      await expect(
        page
          .getByTestId("sidebar-open-chats")
          .filter({ has: page.getByTestId("sidebar-chat-agent_" + origin.agentId) })
          .getByRole("tab"),
      ).toHaveCount(2);
      await page.screenshot({ path: info.outputPath("workspace-tabs.png") });
    } finally {
      await other.cleanup();
      await origin.cleanup();
    }
  });

  test("a single conversation stays in the tree and the terminal keeps its tab", async ({
    page,
  }) => {
    const mock = await seedMockAgentWorkspace({
      repoPrefix: "model-b-leaf-",
      title: "Leaf workspace",
    });

    try {
      // Open the workspace and materialize both an agent tab and a terminal tab.
      await gotoWorkspace(page, mock.workspaceId);
      await expect(
        page.getByTestId(`sidebar-chat-agent_${mock.agentId}`).filter({ visible: true }),
      ).toBeVisible();

      await clickNewTerminal(page);
      await expect(
        page.locator('[data-testid^="workspace-tab-terminal_"]').filter({ visible: true }).first(),
      ).toBeVisible({ timeout: 30_000 });

      const sidebar = page
        .getByTestId("sidebar-project-workspace-list-scroll")
        .filter({ visible: true })
        .first();
      await expect(workspaceRow(page, mock.workspaceId).first()).toBeVisible({ timeout: 30_000 });
      await expect(sidebar.locator('[data-testid^="workspace-tab-"]')).toHaveCount(0);
      await expect(sidebar.getByTestId("sidebar-open-chats")).toHaveCount(1);
      await expect(sidebar.getByTestId(`sidebar-chat-agent_${mock.agentId}`)).toBeVisible();
      await expect(sidebar.locator('[data-testid^="sidebar-terminal-row-"]')).toHaveCount(0);
    } finally {
      await mock.cleanup();
    }
  });

  test("keeps one sidebar row through draft creation while the directory arrives first", async ({
    page,
  }) => {
    const queueFailures: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error" && message.text().includes("Subscription failed")) {
        queueFailures.push(message.text());
      }
    });
    const gate = await delayBrowserAgentCreatedStatus(page);
    const mock = await seedMockAgentWorkspace({
      repoPrefix: "sidebar-draft-",
      title: "Existing conversation",
    });
    try {
      await openAgentRoute(page, mock);
      await expectAgentTabActive(page, mock.agentId);
      const rail = page.getByTestId("workspace-inline-tab").filter({ visible: true });
      await expect(rail).toBeVisible();
      const before = await rail.boundingBox();
      await workspaceRow(page, mock.workspaceId).hover();
      await page.getByTestId(`sidebar-new-chat-${getServerId()}:${mock.workspaceId}`).click();
      await expectComposerVisible(page);
      const tree = page.getByTestId("sidebar-open-chats");
      const chats = tree.getByRole("tab");
      await expect(chats).toHaveCount(2);
      await expect(rail.getByTestId("workspace-current-conversation")).toHaveCount(1);
      expect(Math.abs((await rail.boundingBox())!.y - before!.y)).toBeLessThan(2);
      const draft = chats.nth(1);
      await expect(draft).toHaveAttribute("aria-selected", "true");
      const draftLabel = await draft.innerText();
      const record = await page.evaluateHandle(() => {
        const selector = '[data-testid="sidebar-open-chats"] [role="tab"]';
        const frames: { labels: string[]; selected: boolean }[] = [];
        function capture() {
          const rows = document.querySelectorAll(selector);
          const labels: string[] = [];
          for (const row of rows) labels.push(row.textContent ?? "");
          const selected = rows[1]?.getAttribute("aria-selected") === "true";
          const frame = { labels, selected };
          if (JSON.stringify(frame) !== JSON.stringify(frames.at(-1))) frames.push(frame);
        }
        capture();
        const observer = new MutationObserver(capture);
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ["aria-selected"],
        });
        return { frames, observer };
      });
      await submitMessageWithButton(page, "Summarize this workspace");
      await gate.waitForDelayedCreatedStatus();
      // The directory is allowed to arrive while the create reply is in flight.
      await openCommandCenterWithShortcut(page);
      const panel = page.getByTestId("command-center-panel");
      await panel.getByTestId("command-center-input").fill("@");
      await expect(panel.getByTestId(/^command-center-workspace-.*:agent:/)).toHaveCount(2);
      await page.keyboard.press("Escape");
      gate.release();
      await expect(
        page.getByTestId("user-message").filter({ hasText: "Summarize this workspace" }),
      ).toHaveAttribute("aria-busy", "false", { timeout: 30000 });
      await expect(chats).toHaveCount(2);
      await expect(draft).not.toHaveText(draftLabel);
      await expect(draft).toHaveAttribute("aria-selected", "true");
      const observed = await record.evaluate(({ frames, observer }) => {
        observer.disconnect();
        return frames;
      });
      expect(observed.length).toBeGreaterThan(1);
      for (const frame of observed) {
        expect(frame.labels).toHaveLength(2);
        expect(frame.labels[0]).toBe("Existing conversation");
        expect(frame.selected).toBe(true);
      }
      // Detach the live draft before removing the entire fixture project from the daemon.
      await page.goto("about:blank");
      expect(queueFailures).toEqual([]);
    } finally {
      gate.release();
      await mock.cleanup();
    }
  });

  test("the workspace conversation tree follows the parent section in every grouping", async ({
    page,
  }) => {
    const mock = await seedMockAgentWorkspace({
      repoPrefix: "sidebar-chat-tree-",
      title: "First chat",
    });
    try {
      const other = await mock.client.createAgent({
        provider: "mock",
        cwd: mock.cwd,
        workspaceId: mock.workspaceId,
        title: "Second chat",
        modeId: "load-test",
        model: "e2e-fast-stream",
      });
      await gotoWorkspace(page, mock.workspaceId);
      const row = workspaceRow(page, mock.workspaceId).first();
      const tree = page.getByTestId("sidebar-open-chats");
      const first = page.getByTestId(`sidebar-chat-agent_${mock.agentId}`);
      const second = page.getByTestId(`sidebar-chat-agent_${other.id}`);
      const section = page.getByTestId("sidebar-workspaces-section-header");

      for (const mode of ["project", "status", "none"]) {
        const view = page.getByTestId(`sidebar-view-${mode}`);
        await view.click();
        await expect(view).toHaveAttribute("aria-selected", "true");
        await expect(tree).toHaveCount(1);
        await expect(tree).toHaveCSS("border-left-width", "0px");
        await expect(first).toBeVisible();
        await expect(second).toBeVisible();
        expect((await second.boundingBox())!.x).toBeGreaterThan((await row.boundingBox())!.x);
        await second.click();
        await expect(second).toHaveAttribute("aria-selected", "true");
        await expect(
          page.getByTestId("workspace-current-conversation").filter({ visible: true }),
        ).toHaveText("Second chat");
        await expect(page.getByTestId("workspace-hover-card")).toHaveCount(0);
        await section.click();
        await expect(row).toHaveCount(0);
        await expect(tree).toHaveCount(0);
        await view.click();
        await expect(section).toHaveAttribute("aria-expanded", "true");
        await expect(second).toHaveAttribute("aria-selected", "true");
        await first.click();
        await expect(first).toHaveAttribute("aria-selected", "true");
      }
    } finally {
      await mock.cleanup();
    }
  });

  test("multiple workspaces keep independent manual folds, including on first visit and reload", async ({
    page,
  }) => {
    const seeded = await seedWorkspace({ repoPrefix: "sidebar-multiple-chats-" });
    try {
      const a = seeded.workspaceId;
      const b = await seedSecondWorkspace(seeded, "Other workspace");
      const chat = async (workspaceId: string, title: string) => {
        const created = await seeded.client.createAgent({
          provider: "mock",
          workspaceId,
          cwd: seeded.repoPath,
          title,
          modeId: "load-test",
          model: "e2e-fast-stream",
        });
        return page.getByTestId(`sidebar-chat-agent_${created.id}`);
      };
      const a1 = await chat(a, "First");
      const a2 = await chat(a, "Shared title");
      const b1 = await chat(b, "Other");
      const b2 = await chat(b, "Shared title");
      const rowA = workspaceRow(page, a);
      const rowB = workspaceRow(page, b);
      await gotoWorkspace(page, a);
      await expect(page.getByTestId("sidebar-workspaces-section-header-title")).toHaveCount(0);
      await expect(page.getByTestId("sidebar-open-chats")).toHaveCount(2);
      await expect(b1).toBeVisible();
      await expect(b2).toHaveAttribute("aria-selected", "false");
      await b2.click();
      await expect(workspaceRow(page, b)).toHaveAttribute("aria-selected", "false");
      await expect(b2).toHaveAttribute("aria-selected", "true");
      await expect(a1).toHaveAttribute("aria-selected", "false");
      await expect(a2).toBeVisible();
      await a2.click();
      await expect(a2).toHaveAttribute("aria-selected", "true");
      await expect(b2).toHaveAttribute("aria-selected", "false");
      const route = page.url();
      const key = getServerId() + ":" + b;
      const chevron = page.getByTestId("sidebar-chats-chevron-" + key);
      const plus = page.getByTestId("sidebar-new-chat-" + key);
      const archive = page.getByTestId("sidebar-workspace-archive-button-" + key);
      const arrow = (await chevron.boundingBox())!;
      const rowBox = (await rowB.boundingBox())!;
      expect(arrow.x + arrow.width).toBeLessThanOrEqual(rowBox.x + rowBox.width);
      await rowB.hover();
      await expect(archive).toBeVisible();
      await plus.hover();
      await expect(archive).toBeVisible();
      await page.mouse.click(arrow.x + arrow.width / 2, arrow.y + arrow.height / 2);
      await expect(rowB).toHaveAttribute("aria-expanded", "false");
      await expect(b1).toHaveCount(0);
      await expect(a2).toHaveAttribute("aria-selected", "true");
      await expect(page).toHaveURL(route);
      await rowB.click();
      await expect(b2).toBeVisible();
      await expect(a2).toHaveAttribute("aria-selected", "true");
      await expect(page).toHaveURL(route);
      await rowB.click();
      await expect(b2).toHaveCount(0);
      await expect(a1).toBeVisible();
      for (const mode of ["status", "none", "project"]) {
        await page.getByTestId(`sidebar-view-${mode}`).click();
        await expect(rowB).toHaveAttribute("aria-expanded", "false");
        await expect(a2).toBeVisible();
        await expect(b2).toHaveCount(0);
      }
      await rowA.click();
      await page.reload();
      await expect(rowA).toHaveAttribute("aria-expanded", "false");
      await expect(rowB).toHaveAttribute("aria-expanded", "false");
      await expect(page.getByTestId("sidebar-open-chats")).toHaveCount(0);
      await rowB.focus();
      await page.keyboard.press("Enter");
      await expect(b2).toBeVisible();
      await expect(b2).toHaveAttribute("aria-selected", "false");
      await rowB.press("Space");
      await expect(rowB).toHaveAttribute("aria-expanded", "false");
      await expect(b2).toHaveCount(0);
      await expect(a1).toHaveCount(0);
      await expect(page.getByTestId("workspace-hover-card")).toHaveCount(0);
    } finally {
      await seeded.cleanup();
    }
  });

  test("a running chat and a done chat share one workspace row in the running group", async ({
    page,
  }) => {
    const idleProject = await seedWorkspace({ repoPrefix: "model-b-status-idle-" });
    const activeMock = await seedMockAgentWorkspace({
      repoPrefix: "model-b-status-active-",
      title: "Working workspace",
      initialPrompt: "stay busy",
      model: "one-minute-stream",
    });

    try {
      const finished = await activeMock.client.createAgent({
        provider: "mock",
        workspaceId: activeMock.workspaceId,
        cwd: activeMock.cwd,
        title: "Idle chat",
        modeId: "load-test",
        model: "e2e-fast-stream",
      });
      await gotoWorkspace(page, activeMock.workspaceId);
      await waitForSidebarHydration(page);
      await expect(workspaceRow(page, idleProject.workspaceId)).toBeVisible({ timeout: 30_000 });

      // Switch to status grouping.
      await selectSidebarStatusGrouping(page);

      const sidebar = page
        .getByTestId("sidebar-status-list-scroll")
        .filter({ visible: true })
        .first();

      // The idle workspace lands in the Done bucket; the busy mock-agent workspace
      // lands in the Working bucket. Each workspace is bucketed independently.
      await expect(page.getByTestId("sidebar-status-group-done")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("sidebar-status-group-running")).toBeVisible({
        timeout: 60_000,
      });
      await expect(workspaceRow(page, idleProject.workspaceId).first()).toBeVisible({
        timeout: 30_000,
      });
      await expect(workspaceRow(page, activeMock.workspaceId).first()).toBeVisible({
        timeout: 60_000,
      });
      await expect(workspaceRow(page, idleProject.workspaceId).first()).toHaveAccessibleName(
        `${idleProject.projectDisplayName}, ${idleProject.workspaceName}`,
      );
      await expect(workspaceRow(page, activeMock.workspaceId).first()).toHaveAccessibleName(
        /Working$/,
      );

      // The expanded workspace leaves the badge on the running chat.
      await expect(sidebar.locator('[data-testid^="workspace-tab-"]')).toHaveCount(0);
      await expect(
        workspaceRow(page, idleProject.workspaceId)
          .first()
          .getByTestId("sidebar-workspace-project"),
      ).toHaveText(idleProject.projectDisplayName);
      await expect(
        workspaceRow(page, activeMock.workspaceId).first().getByTestId("sidebar-workspace-project"),
      ).not.toBeEmpty();

      // The busy workspace is grouped under Working, the idle one under Done:
      // changing one workspace's status moved only that row.
      const workingRows = page.getByTestId("sidebar-status-group-rows-running");
      const doneRows = page.getByTestId("sidebar-status-group-rows-done");
      await expect(
        workingRows.getByTestId(`sidebar-chat-agent_${activeMock.agentId}`),
      ).toBeVisible();
      await expect(workingRows.getByTestId(`sidebar-chat-agent_${finished.id}`)).toBeVisible();
      await expect(doneRows.getByTestId(`sidebar-chat-agent_${finished.id}`)).toHaveCount(0);
      await expect(
        workingRows.getByTestId(`sidebar-workspace-row-${getServerId()}:${activeMock.workspaceId}`),
      ).toBeVisible({ timeout: 60_000 });
      await expect(
        doneRows.getByTestId(`sidebar-workspace-row-${getServerId()}:${idleProject.workspaceId}`),
      ).toBeVisible({ timeout: 30_000 });
      // The busy workspace is NOT also sitting in the Done bucket — only its own
      // row moved.
      await expect(
        doneRows.getByTestId(`sidebar-workspace-row-${getServerId()}:${activeMock.workspaceId}`),
      ).toHaveCount(0);
    } finally {
      await idleProject.cleanup();
      await activeMock.cleanup();
    }
  });
});
