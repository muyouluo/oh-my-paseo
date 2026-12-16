import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pluginRequirements } from "../support/helpers/plugin-fixture";
import { approveClientPluginsInUi } from "../support/helpers/plugin-execution-approval";
import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { seedWorkspace } from "../support/helpers/seed-client";
import { getServerId } from "../support/helpers/server-id";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import {
  clickSettingsBackToWorkspace,
  openSettingsHostSection,
  openSettingsSection,
  serveJson,
} from "../support/helpers/settings";

test("keeps the selected workspace visible when switching themes", async ({ page }, testInfo) => {
  const workspace = await seedWorkspace({
    repoPrefix: "theme-selected-workspace-",
    title: "Selected workspace",
  });

  try {
    const row = page.getByTestId(`sidebar-workspace-row-${getServerId()}:${workspace.workspaceId}`);
    const themePicker = page.getByRole("radiogroup", { name: "Theme" });

    await test.step("Check the theme picker defaults", async () => {
      await page.goto("/settings");
      await openSettingsSection(page, "appearance");

      await expect(themePicker.getByRole("radio", { name: "System", exact: true })).toBeChecked();
      await expect(themePicker.getByRole("radio").first()).toHaveAccessibleName("System");
      await expect(
        themePicker.getByRole("radio", { name: "Pure black", exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath("appearance-theme-picker.png"),
        fullPage: true,
      });
    });

    for (const { name, preference, titleColor, screenshot } of [
      {
        name: "Light",
        preference: "light",
        titleColor: "rgb(0, 100, 204)",
        screenshot: "light-selected-workspace.png",
      },
      {
        name: "Pure black",
        preference: "pureBlack",
        titleColor: "rgb(124, 203, 160)",
        screenshot: "pure-black-selected-workspace.png",
      },
    ]) {
      await test.step(`Start with ${name} saved and select the workspace`, async () => {
        await page.evaluate((theme) => {
          localStorage.setItem("@paseo:app-settings", JSON.stringify({ theme }));
        }, preference);

        await gotoAppShell(page);
        await expect(row).toBeVisible({ timeout: 30_000 });
        await row.click();
        await expect(row).toHaveAttribute("aria-selected", "true");
        // The selected row keeps its blue wash. The title uses the current theme's accent.
        await expect(row).toHaveCSS("background-color", "rgba(44, 142, 255, 0.13)");
        await expect(
          row.getByTestId(`sidebar-workspace-title-${getServerId()}:${workspace.workspaceId}`),
        ).toHaveCSS("color", titleColor);
        await page.screenshot({ path: testInfo.outputPath(screenshot), fullPage: true });
      });
    }
  } finally {
    await workspace.cleanup();
  }
});

test("Plugin snow follows the theme and keeps the draft when turned off", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const agent = await seedMockAgentWorkspace({ repoPrefix: "theme-snow-", title: "Composer" });
  const directory = await mkdtemp(path.join(tmpdir(), "paseo-frost-"));
  const previous = await agent.client.getDaemonConfig();
  const id = "frost-e2e";
  try {
    const colors = {
      background: "#ffffff",
      foreground: "#111111",
      raised: "#eeeeee",
      control: "#cccccc",
      border: "#aaaaaa",
      mutedForeground: "#555555",
      ring: "#548bc6",
    };
    const composerEffect = {
      effect: "frost",
      snow: "#548bc6",
      ice: "#a8ccee",
      surface: "#ffffff",
      edge: "#dddddf",
      rim: "#f8f8f9",
      crease: "#ededee",
      speed: 1,
      layers: 5,
    };
    const themes = ["light", "dark"].map((appearance) => ({
      id: appearance,
      name: "Snow " + appearance,
      appearance,
      colors,
      composer: composerEffect,
    }));
    await writeFile(
      path.join(directory, "paseo-plugin.json"),
      JSON.stringify({ id, requirements: pluginRequirements }),
    );
    await writeFile(
      path.join(directory, "index.client.ts"),
      "export default function register(client) { for(const item of " +
        JSON.stringify(themes) +
        ") client.addTheme(item); return () => {}; }",
    );
    await agent.client.patchDaemonConfig({ pluginsEnabled: true });
    await agent.client.installDirectoryPlugin(directory);
    await openAgentRoute(page, agent);
    await approveClientPluginsInUi(page, [id]);
    const composer = page.getByTestId("message-input-root").filter({ visible: true });
    const input = composer.getByRole("textbox").first();
    const snow = composer.getByTestId("composer-snowfall");
    const bank = composer.getByTestId("composer-snow-bank");
    const toggle = page.getByTestId("composer-snow-toggle");
    const openAppearance = async () => {
      await page.getByTestId("sidebar-settings").filter({ visible: true }).first().click();
      await openSettingsSection(page, "appearance");
    };
    const selectTheme = async (name: string) => {
      const tile = page.getByRole("radio", { name, exact: true });
      await tile.click();
      await expect(tile).toBeChecked();
    };
    await expect(input).toBeVisible();
    await openAppearance();
    await expect(toggle).toHaveCount(0);
    await selectTheme("Snow light");
    await expect(toggle).toBeChecked();
    await clickSettingsBackToWorkspace(page);
    await expect(bank).toBeVisible();
    await expect(snow).toBeVisible();
    await expect
      .poll(() => snow.evaluate((node) => node.getAnimations({ subtree: true })[0]?.playState))
      .toBe("running");

    await input.click();
    await input.fill("Keep this draft");
    await openAppearance();
    await selectTheme("Snow dark");
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await clickSettingsBackToWorkspace(page);
    await expect(input).toHaveValue("Keep this draft");
    await expect(composer.getByTestId("composer-frost-frame")).toBeVisible();
    await expect(snow).toHaveCount(0);
    await expect(bank).toHaveCount(0);

    await openAppearance();
    await toggle.click();
    await expect(toggle).toBeChecked();
    await clickSettingsBackToWorkspace(page);
    await expect(snow).toBeVisible();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload({ waitUntil: "commit" });
    await expect(bank).toBeVisible();
    await expect(snow).toHaveCount(0);
    await openAppearance();
    const override = page.getByTestId("composer-snow-motion-toggle");
    await expect(override).not.toBeChecked();
    await override.click();
    await expect(override).toBeChecked();
    await clickSettingsBackToWorkspace(page);
    await page.reload({ waitUntil: "commit" });
    await expect(snow).toBeVisible();
    // Compare actual positions, not just whether an animation was registered.
    const layer = snow.locator(":scope > div").first();
    const y = () => layer.evaluate((el) => el.getBoundingClientRect().y);
    let previousY = await y();
    await expect
      .poll(async () => {
        const currentY = await y();
        const delta = currentY - previousY;
        previousY = currentY;
        return delta;
      })
      .toBeGreaterThan(1);
    await openAppearance();
    await override.click();
    await expect(override).not.toBeChecked();
    await clickSettingsBackToWorkspace(page);
    await expect(snow).toHaveCount(0);
    await expect(bank).toBeVisible();

    if (process.env.EXPO_PUBLIC_OH_MY_PASEO_BUILD === "1") {
      await serveJson(
        page,
        "https://raw.githubusercontent.com/muyouluo/oh-my-paseo-plugins/main/catalog.json",
        {
          version: 1,
          plugins: [{ id, name: "Snow", summary: "Snow themes", path: "themes/snow" }],
        },
      );
      await page.getByTestId("sidebar-settings").filter({ visible: true }).first().click();
      await openSettingsHostSection(page, getServerId(), "plugins");
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByTestId("plugin-tab-curated").click();
      const card = page.getByTestId(`curated-${id}`);
      await expect(card.getByRole("radio", { name: "Snow dark" })).toBeChecked();
      await card.getByTestId(`curated-manage-${id}`).click();
      await page.getByRole("button", { name: "Back", exact: true }).first().click();
      await card.getByRole("radio", { name: "Snow light" }).click();
      await expect(card.getByRole("radio", { name: "Snow light" })).toBeChecked();
      await expect(card.getByTestId("composer-snow-toggle")).toBeChecked();
      await page.setViewportSize({ width: 1440, height: 900 });
      await openAgentRoute(page, agent);
    }
    await openAppearance();
    await selectTheme("Dark");
    await expect(toggle).toHaveCount(0);
    await clickSettingsBackToWorkspace(page);
    await expect(input).toHaveValue("Keep this draft");
    await expect(composer.getByTestId("composer-frost-frame")).toHaveCount(0);
  } finally {
    await agent.client.removePlugin(id).catch(() => undefined);
    await agent.client.patchDaemonConfig({
      pluginsEnabled: previous.config.pluginsEnabled ?? false,
    });
    await agent.cleanup();
    await rm(directory, { recursive: true, force: true });
  }
});

test("applies the interface font size to settings text", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("@paseo:app-settings", JSON.stringify({ uiBaseFontSize: 21 }));
  });
  await page.goto("/settings");
  await expect(page.getByTestId("settings-sidebar")).toBeVisible();
  await openSettingsSection(page, "appearance");

  const sectionTitle = page.getByText("Theme", { exact: true }).first();
  await expect(sectionTitle).toHaveCSS("font-size", "18px");

  const interfaceSizeInput = page.getByLabel("Interface font size");
  const contentSizeInput = page.getByLabel("Content font size");
  await expect(interfaceSizeInput).toHaveValue("21");
  await expect(contentSizeInput).toHaveValue("21");
  await interfaceSizeInput.fill("12");
  await interfaceSizeInput.press("Tab");

  await expect(interfaceSizeInput).toHaveValue("12");
  await expect(contentSizeInput).toHaveValue("21");
  await expect(sectionTitle).toHaveCSS("font-size", "10px");
});

test("applies the content font size to an already-open chat", async ({ page }) => {
  const agent = await seedMockAgentWorkspace({ repoPrefix: "chat-font-size-", title: "Font size" });
  const prompt = "Existing message for the font size check";
  try {
    await agent.client.sendAgentMessage(agent.agentId, prompt);
    await agent.client.waitForFinish(agent.agentId, 30_000);
    await openAgentRoute(page, agent);

    const userText = page.getByText(prompt, { exact: true });
    const assistantText = page.getByTestId("assistant-message").first().locator("p").first();
    const initialSize = await test.step("Read both messages at the default size", async () => {
      await expect(userText).toBeVisible();
      await expect(assistantText).toBeVisible();
      return userText.evaluate((element) => getComputedStyle(element).fontSize);
    });
    const timeOrigin = await page.evaluate(() => performance.timeOrigin);

    await test.step("Increase Content font size and return to the same chat", async () => {
      await page.getByTestId("sidebar-settings").filter({ visible: true }).first().click();
      await openSettingsSection(page, "appearance");
      const size = page.getByRole("textbox", { name: "Content font size", exact: true });
      await size.fill("21");
      await size.press("Tab");
      await expect(size).toHaveValue("21");
      await clickSettingsBackToWorkspace(page);
    });

    await test.step("Read both messages at the new size without reloading", async () => {
      expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
      await expect(assistantText).not.toHaveCSS("font-size", initialSize);
      const updatedSize = await assistantText.evaluate(
        (element) => getComputedStyle(element).fontSize,
      );
      await expect(userText).toHaveCSS("font-size", updatedSize);
    });
  } finally {
    await agent.cleanup();
  }
});

test("keeps agent tab menu labels whole at the largest interface font size", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    localStorage.setItem("@paseo:app-settings", JSON.stringify({ uiBaseFontSize: 21 }));
  });
  const agent = await seedMockAgentWorkspace({
    repoPrefix: "tab-menu-font-size-",
    title: "Tab menu",
  });
  try {
    await openAgentRoute(page, agent);
    const tab = page.getByTestId(`workspace-tab-agent_${agent.agentId}`).first();
    await expect(tab).toBeVisible({ timeout: 30_000 });
    await tab.click({ button: "right" });

    const menu = page.getByTestId(`workspace-tab-context-agent_${agent.agentId}`);
    const item = page.getByTestId(
      `workspace-tab-context-agent_${agent.agentId}-copy-resume-command`,
    );
    const label = item.getByText("Copy resume command", { exact: true });
    await expect(label).toHaveCSS("font-size", "21px");
    await menu.screenshot({ path: testInfo.outputPath("agent-tab-menu-21px.png") });

    // A single-line label that ellipsizes has a scrollWidth wider than its clientWidth.
    const overflow = await label.evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  } finally {
    await agent.cleanup();
  }
});
