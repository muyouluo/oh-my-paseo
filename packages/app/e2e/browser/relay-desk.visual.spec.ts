import { expect, test, type Page } from "../support/fixtures";
import { addConnectedHostAndReload } from "../support/helpers/hosts";
import { startIsolatedHostDaemon } from "../support/helpers/isolated-host-daemon";
import { enableRelayDesk } from "../support/helpers/relay-desk";
import { openAgentRoute } from "../support/helpers/mock-agent";
import { seedWorkspace, type SeededWorkspace } from "../support/helpers/seed-client";
import { waitForSettledPosition } from "../support/helpers/sheet-layout";
import { expectMobileAgentSidebarVisible } from "../support/helpers/sidebar";

// Snapshots are platform-specific. The visual job pins Chromium, its OS and CJK fonts.
test.skip(process.env.PASEO_RELAY_VISUAL !== "1", "Run the dedicated Relay Desk visual job.");
test.use({ locale: "zh-CN", timezoneId: "UTC", deviceScaleFactor: 1 });

const review = {
  project: "支付网关",
  workspace: "订单服务",
  title: "审查支付重试逻辑",
  question: "检查弱网重试时同一笔订单会不会重复入账。",
  finding: "应在首次提交前生成幂等键",
  evidence: "首次请求已提交，客户端没有收到回执。重试时复用原来的键，服务端就能返回第一次的结果。",
};
const regression = {
  project: "收银台",
  workspace: "移动端结算",
  title: "弱网环境回归测试",
  question: "复现断线重连场景，核对回归测试结果。",
  finding: "断网 30 秒后恢复连接",
  evidence:
    "17 项测试通过，另有 1 项可稳定复现。队列会用新编号重发未收到回执的订单，短暂切换网络时没有出现这个问题。",
};

async function prepareReply(workspace: SeededWorkspace, source: typeof review) {
  const { client, projectId, repoPath, workspaceId } = workspace;
  // Name the actual project so its random temporary directory never leaks into the preview.
  await client.renameProject(projectId, source.project);
  const agent = await client.createAgent({
    provider: "mock",
    cwd: repoPath,
    workspaceId,
    modeId: "load-test",
    model: "e2e-fast-stream",
    title: source.title,
    initialPrompt: source.question,
    featureValues: { mockAssistantResponse: `**${source.finding}**\n\n${source.evidence}` },
  });
  await client.waitForFinish(agent.id, 30_000);
  return { agentId: agent.id, workspaceId };
}

const layouts = [
  { name: "desktop", viewport: { width: 1440, height: 900 } },
  { name: "phone", viewport: { width: 390, height: 844 } },
] as const;

async function captureDesk(page: Page, name: string, phone: boolean, compare: boolean) {
  await page.mouse.move(0, 0);
  const desk = page.getByTestId("relay-desk");
  await waitForSettledPosition(desk);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));

  // The daemon, not the browser clock, owns reply timestamps. Highlight exactly those glyphs
  // for capture, leaving the label, real text layout and every other pixel under comparison.
  const clocks = page
    .locator(compare ? '[data-testid^="relay-source-"]' : '[data-testid="relay-preview"]')
    .getByText(/(?:^| · )(?:星期. )?\d{1,2}:\d{2}$/u)
    .filter({ visible: true });
  await expect(clocks).toHaveCount(compare && !phone ? 2 : 1);
  await clocks.evaluateAll((labels) => {
    const ranges = labels.map((label) => {
      const node = label.lastChild;
      if (!(node instanceof Text)) throw new Error("Expected a text timestamp");
      const range = new Range();
      const separator = node.data.lastIndexOf("· ");
      range.setStart(node, separator === -1 ? 0 : separator + 2);
      range.setEnd(node, node.length);
      return range;
    });
    CSS.highlights.set("relay-clock", new Highlight(...ranges));
  });

  const options = {
    animations: "disabled",
    caret: "hide",
    scale: "css",
    threshold: 0.15,
    maxDiffPixels: 64,
  } as const;
  if (phone) {
    // On compact screens the test ID belongs to the sheet header. Exclude the live app
    // underneath the translucent backdrop, keeping the entire header, body and bottom actions.
    const header = await desk.boundingBox();
    const viewport = page.viewportSize();
    if (!header || !viewport) throw new Error("Relay sheet is not laid out");
    const y = Math.floor(header.y);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThan(viewport.height * 0.2);
    await expect.soft(page).toHaveScreenshot(name, {
      ...options,
      clip: { x: 0, y, width: viewport.width, height: viewport.height - y },
    });
  } else {
    const dialog = desk.getByRole("dialog");
    await expect(dialog).toBeInViewport({ ratio: 0.999 });
    await expect.soft(dialog).toHaveScreenshot(name, options);
  }
}

for (const { name, viewport } of layouts) {
  for (const colorScheme of ["light", "dark"] as const) {
    const phone = name === "phone";
    test.describe(`Relay Desk · ${name} · ${colorScheme}`, () => {
      test.use({ viewport, hasTouch: phone });
      test("preview and compare replies from two online hosts", async ({ page }) => {
        test.setTimeout(150_000);
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        const secondary = await startIsolatedHostDaemon("relay-visual-vega");
        const projects: SeededWorkspace[] = [];
        try {
          const first = await seedWorkspace({
            repoPrefix: "relay-atlas-",
            title: review.workspace,
          });
          projects.push(first);
          const second = await seedWorkspace({
            repoPrefix: "relay-vega-",
            title: regression.workspace,
            port: secondary.port,
          });
          projects.push(second);
          const atlas = await prepareReply(first, review);
          const vega = await prepareReply(second, regression);
          // Keep the list's relative ages stable through page loads and slow screenshots.
          const capturedAt = new Date();
          await enableRelayDesk(page);
          await openAgentRoute(page, atlas);
          await addConnectedHostAndReload(page, {
            serverId: secondary.serverId,
            port: secondary.port,
            label: "Vega",
            primaryLabel: "Atlas",
          });
          await expect(
            page
              .getByTestId("assistant-message")
              .filter({ hasText: review.finding, visible: true })
              .first(),
          ).toBeVisible({ timeout: 30_000 });
          await page.clock.setFixedTime(capturedAt);
          await page.addStyleTag({ content: "::highlight(relay-clock) { color: transparent; }" });
          if (phone) {
            await page.getByRole("button", { name: "打开菜单", exact: true }).click();
            await expectMobileAgentSidebarVisible(page);
          }
          await page.getByTestId("relay-desk-open").click();
          const atlasRow = page.getByTestId(`relay-row-${atlas.agentId}`);
          const vegaRow = page.getByTestId(`relay-row-${vega.agentId}`);
          await expect(vegaRow).toContainText("Vega", { timeout: 30_000 });
          await expect(atlasRow).toContainText("Atlas");
          await expect(atlasRow).toContainText("已完成");
          await expect(vegaRow).toContainText("待查看");
          await expect(page.getByTestId("relay-desk")).toContainText("2/2");
          await atlasRow.click();
          await expect(page.getByTestId("relay-preview")).toContainText(review.finding);
          await page.getByTestId("relay-pin").click();
          await vegaRow.click();
          await expect(page.getByTestId("relay-preview")).toContainText(regression.evidence);
          await expect(page.getByTestId("relay-tray-1")).toContainText(review.title);
          await expect(page.getByTestId("relay-pin")).toBeInViewport({ ratio: 0.999 });
          await captureDesk(page, `${name}-${colorScheme}-preview.png`, phone, false);
          await page.getByTestId("relay-pin").click();
          await page.getByTestId("relay-compare").click();
          await expect(page.getByTestId("relay-source-1")).toContainText(review.finding);
          if (phone) await page.getByTestId("relay-page-2").click();
          await expect(page.getByTestId("relay-source-2")).toContainText(regression.evidence);
          await expect(page.getByTestId("relay-destination")).toContainText(review.workspace);
          await expect(page.getByTestId("relay-draft")).toBeEnabled();
          await expect(page.getByTestId("relay-draft")).toBeInViewport({ ratio: 0.999 });
          await captureDesk(page, `${name}-${colorScheme}-compare.png`, phone, true);
        } finally {
          try {
            await Promise.all(projects.map((project) => project.cleanup()));
          } finally {
            await secondary.close();
          }
        }
      });
    });
  }
}
