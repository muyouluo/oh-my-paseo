import { buildHostWorkspaceRoute } from "../../src/utils/host-routes";
import { zhCN } from "../../src/i18n/resources/zh-CN";
import { expect, test, type Page } from "../support/fixtures";
import { installDaemonWebSocketGate } from "../support/helpers/daemon-websocket-gate";
import { addConnectedHostAndReload } from "../support/helpers/hosts";
import { startIsolatedHostDaemon } from "../support/helpers/isolated-host-daemon";
import {
  openAgentRoute,
  seedMockAgentWorkspace,
  type MockAgentWorkspace,
} from "../support/helpers/mock-agent";
import { openSettings } from "../support/helpers/app";
import { enableRelayDesk } from "../support/helpers/relay-desk";
import { clickSettingsBackToWorkspace } from "../support/helpers/settings";
import { expectAppRoute } from "../support/helpers/route-assertions";
import { waitForSettledPosition } from "../support/helpers/sheet-layout";
import {
  expectMobileAgentSidebarHidden,
  expectMobileAgentSidebarVisible,
} from "../support/helpers/sidebar";

test.use({ locale: "zh-CN" });

const atlasPrompt = "检查弱网重试时同一笔订单会不会重复入账。";
const vegaPrompt = "复现断线重连场景，核对回归测试结果。";
const atlasFinding = "应在首次提交前生成幂等键";
const vegaFinding = "断网 30 秒后恢复连接";
const earlierReply = "首次回归发现两次扣款，尚未确定触发条件。";
const atlasReply = [
  "重复入账发生在请求已经提交、客户端却没收到回执的时候。",
  `${atlasFinding}，后续重试复用同一个键。服务端按订单和用户校验，命中已有记录时返回第一次的结果。`,
  "还需验证两个窗口同时提交同一笔订单。",
].join("\n\n");
const vegaReply = [
  "回归测试通过 17 项，另有 1 项可以稳定复现。",
  `${vegaFinding}，队列会用新编号重新发送尚未收到回执的订单。短暂切换网络时没有出现这个问题。`,
  "建议增加持久化队列恢复用例，对比重试前后的请求编号。",
].join("\n\n");

function seedReview() {
  return seedMockAgentWorkspace({
    repoPrefix: "支付网关-",
    title: "审查支付重试逻辑",
    initialPrompt: atlasPrompt,
    featureValues: { mockAssistantResponse: atlasReply },
  });
}

async function showReply(page: Page, agentId: string, finding: string) {
  await page.getByTestId(`relay-row-${agentId}`).click();
  await expect(page.getByTestId("relay-preview")).toContainText(finding);
}

async function expectEqualColumns(page: Page) {
  const studio = page.getByTestId("relay-studio");
  const left = page.getByTestId("relay-source-1");
  const right = page.getByTestId("relay-source-2");
  await expect(left).toBeInViewport({ ratio: 0.9999 });
  await expect(right).toBeInViewport({ ratio: 0.9999 });
  // Two equal, overflowing columns would still hide part of the second reply.
  await expect
    .poll(async () => {
      const [frame, a, b] = await Promise.all([
        studio.boundingBox(),
        left.boundingBox(),
        right.boundingBox(),
      ]);
      if (!frame || !a || !b) return Infinity;
      const half = frame.width / 2;
      return Math.max(
        Math.abs(a.x - frame.x),
        Math.abs(b.x - frame.x - half),
        Math.abs(a.width - half),
        Math.abs(b.width - half),
      );
    })
    .toBeLessThanOrEqual(2);
}

async function expectPhoneActions(page: Page) {
  const draft = page.getByTestId("relay-draft");
  await waitForSettledPosition(draft);
  await expect(draft).toBeInViewport({ ratio: 0.9999 });
  await expect(draft).toBeEnabled();
  await expect(page.getByTestId("relay-destination")).toBeInViewport({ ratio: 0.9999 });
  await expect(page.getByTestId("relay-add")).toBeInViewport({ ratio: 0.9999 });
}

test("Relay Desk defaults off and both entry points follow the saved switch", async ({ page }) => {
  test.setTimeout(120_000);
  const seed = await seedReview();
  try {
    await seed.client.waitForFinish(seed.agentId, 30_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAgentRoute(page, seed);
    const toggle = page.getByTestId("settings-relay-desk-row").getByRole("switch");
    const reply = page
      .getByTestId("assistant-message")
      .filter({ hasText: atlasFinding, visible: true });
    const sidebar = page.getByTestId("relay-desk-open");
    const turn = page.getByTestId("relay-turn");
    await expect(reply).toBeVisible();
    await expect(page.getByTestId("sidebar-settings").first()).toBeVisible();
    await expect(sidebar).toHaveCount(0);
    await expect(turn).toHaveCount(0);
    for (const enabled of [true, false]) {
      await openSettings(page);
      await expect(toggle).toBeChecked({ checked: !enabled });
      await toggle.click();
      await expect(toggle).toBeChecked({ checked: enabled });
      await clickSettingsBackToWorkspace(page);
      await expect(reply).toBeVisible();
      await expect(sidebar).toHaveCount(enabled ? 1 : 0);
      await expect(turn).toHaveCount(enabled ? 1 : 0);
      await page.reload();
      await expect(reply).toBeVisible();
      await expect(sidebar).toHaveCount(enabled ? 1 : 0);
      await expect(turn).toHaveCount(enabled ? 1 : 0);
    }
  } finally {
    await seed.cleanup();
  }
});

test("compares replies from two hosts and stages an editable draft on the chosen host", async ({
  page,
}, testInfo) => {
  test.setTimeout(150_000);
  const secondary = await startIsolatedHostDaemon("relay-vega");
  const seeds: MockAgentWorkspace[] = [];
  try {
    const atlas = await seedReview();
    seeds.push(atlas);
    const vega = await seedMockAgentWorkspace({
      port: secondary.port,
      repoPrefix: "收银台-",
      title: "弱网环境回归测试",
      initialPrompt: vegaPrompt,
      featureValues: { mockAssistantResponse: vegaReply },
    });
    seeds.push(vega);
    await Promise.all(seeds.map((seed) => seed.client.waitForFinish(seed.agentId, 30_000)));
    await atlas.client.setWorkspaceTitle(atlas.workspaceId, "订单服务");
    await vega.client.setWorkspaceTitle(vega.workspaceId, "移动端结算");
    const gates = [
      await installDaemonWebSocketGate(page),
      await installDaemonWebSocketGate(page, { port: secondary.port }),
    ];
    await page.setViewportSize({ width: 1440, height: 900 });
    await enableRelayDesk(page);
    await openAgentRoute(page, atlas);
    await addConnectedHostAndReload(page, {
      serverId: secondary.serverId,
      port: secondary.port,
      label: "Vega",
      primaryLabel: "Atlas",
    });
    await page.getByTestId("relay-desk-open").click({ timeout: 30_000 });
    const hostFilter = page.getByTestId(`relay-host-${secondary.serverId}`);
    await hostFilter.click();
    await expect(page.getByTestId(`relay-row-${atlas.agentId}`)).toHaveCount(0);
    await expect(page.getByTestId(`relay-row-${vega.agentId}`)).toBeVisible();
    await hostFilter.click();
    await showReply(page, atlas.agentId, atlasFinding);
    await page.getByTestId("relay-pin").click();
    await page.getByTestId("relay-search").fill("弱网 Vega");
    await expect(page.getByTestId(`relay-row-${atlas.agentId}`)).toHaveCount(0);
    await showReply(page, vega.agentId, vegaFinding);
    await page.getByTestId("relay-search").clear();
    await expect(page.getByTestId(`relay-row-${atlas.agentId}`)).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("relay-desk.png") });
    await page.getByTestId("relay-pin").click();
    await page.getByTestId("relay-tray-1").click();
    await expect(page.getByTestId("relay-preview")).toContainText(atlasFinding);
    await page.getByTestId("relay-compare").click();
    await expect(page.getByTestId("relay-source-1")).toContainText(atlasFinding);
    await expect(page.getByTestId("relay-source-2")).toContainText(vegaFinding);
    await page.getByTestId("relay-intent-synthesize").click();
    await page.getByTestId("relay-destination").click();
    await page.getByTestId(`relay-target-${vega.workspaceId}`).click();
    await expect(page.getByTestId("relay-destination")).toContainText("Vega");
    await expect(page.getByTestId("relay-draft")).toBeEnabled();
    await expectEqualColumns(page);
    await page.screenshot({ path: testInfo.outputPath("relay-compare.png") });
    await page.getByTestId("relay-draft").click();
    await expectAppRoute(page, buildHostWorkspaceRoute(secondary.serverId, vega.workspaceId));
    const draft = page.getByRole("textbox", {
      name: zhCN.composer.input.accessibilityLabel,
      exact: true,
    });
    await expect(draft).toBeEditable();
    await expect(draft).toHaveValue(/Atlas.+应在首次提交前生成幂等键.+Vega.+断网 30 秒后恢复连接/s);
    const text = await draft.inputValue();
    expect(text).not.toContain(atlasPrompt);
    expect(text).not.toContain(vegaPrompt);
    await draft.fill(`${text}\n请先列出两边仍未覆盖的场景。`);
    await expect(draft).toHaveValue(/仍未覆盖的场景。$/);
    for (const gate of gates) {
      expect(gate.getClientRequestCount("fetch_agent_timeline_request")).toBeGreaterThan(0);
      expect(gate.getClientRequestCount("create_agent_request")).toBe(0);
      expect(gate.getClientRequestCount("agent.create.request")).toBe(0);
      expect(gate.getClientRequestCount("send_agent_message_request")).toBe(0);
    }
  } finally {
    await Promise.all(seeds.map((seed) => seed.cleanup()));
    await secondary.close();
  }
});

test("a phone can compare sibling chats, remove sources and open the exact conversation", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 390, height: 844 });
  const seed = await seedReview();
  try {
    await seed.client.waitForFinish(seed.agentId, 30_000);
    const other = await seed.client.createAgent({
      provider: "mock",
      cwd: seed.cwd,
      workspaceId: seed.workspaceId,
      title: "弱网环境回归测试",
      modeId: "load-test",
      model: "e2e-fast-stream",
      initialPrompt: "先跑一轮断线测试。",
      featureValues: { mockAssistantResponses: [earlierReply, vegaReply] },
    });
    await seed.client.waitForFinish(other.id, 30_000);
    await seed.client.sendAgentMessage(other.id, vegaPrompt);
    await seed.client.waitForFinish(other.id, 30_000);
    await seed.client.setWorkspaceTitle(seed.workspaceId, "订单服务");
    await enableRelayDesk(page);
    await openAgentRoute(page, seed);
    const messages = page.getByTestId("assistant-message").filter({ visible: true });
    await expect(messages.filter({ hasText: atlasFinding })).toBeVisible();
    await page.getByRole("button", { name: "打开菜单", exact: true }).click();
    await expectMobileAgentSidebarVisible(page);
    await page.getByTestId("relay-desk-open").click();
    await showReply(page, seed.agentId, atlasFinding);
    await page.getByTestId("relay-pin").click();
    await expect(page.getByTestId(`relay-row-${other.id}`)).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath("relay-phone.png") });
    await showReply(page, other.id, vegaFinding);
    await expect(page.getByTestId("relay-open-chat")).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath("relay-phone-preview.png") });
    await page.getByTestId("relay-pin").click();
    await page.getByTestId("relay-compare").click();
    await expect(page.getByTestId("relay-source-1")).toContainText(atlasFinding);
    await page.getByTestId("relay-page-2").click();
    await expect(page.getByTestId("relay-source-2")).toContainText(vegaFinding);
    await expectPhoneActions(page);
    await page.screenshot({ path: testInfo.outputPath("relay-phone-compare.png") });
    await page.setViewportSize({ width: 320, height: 640 });
    await expectPhoneActions(page);
    await expect(page.getByTestId("relay-source-2")).toContainText(vegaFinding);
    await expect
      .poll(async () => (await page.getByTestId("relay-destination").boundingBox())?.width ?? 0)
      .toBeGreaterThan(260);
    await page.screenshot({ path: testInfo.outputPath("relay-small-phone.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await expectPhoneActions(page);
    await page.getByTestId("relay-remove-2").click();
    await expect(page.getByTestId("relay-source-1")).toContainText(atlasFinding);
    await page.getByTestId("relay-remove-1").click();
    await expect(page.getByTestId("relay-studio")).toBeHidden();
    await showReply(page, other.id, vegaFinding);
    await page.getByTestId("relay-open-chat").click();
    await expectMobileAgentSidebarHidden(page);
    await expect(messages.filter({ hasText: vegaFinding })).toBeVisible();
    await expect(messages.filter({ hasText: atlasFinding })).toBeHidden();
    const turns = page.getByTestId("relay-turn").filter({ visible: true });
    await expect(turns).toHaveCount(2);
    await turns.first().click();
    const original = page.getByTestId("relay-source-1");
    await expect(original).toContainText(earlierReply);
    await expect(page.getByTestId("relay-destination")).toContainText("订单服务");
    await page.getByTestId("relay-add").click();
    await expect(page.getByTestId("relay-tray-1")).toContainText("弱网环境回归测试");
    await showReply(page, seed.agentId, atlasFinding);
    await page.getByTestId("relay-pin").click();
    await page.getByTestId("relay-compare").click();
    await expect(original).toContainText(earlierReply);
    await expect(original).not.toContainText(vegaFinding);
    await page.getByTestId("relay-page-2").click();
    await expect(page.getByTestId("relay-source-2")).toContainText(atlasFinding);
  } finally {
    await seed.cleanup();
  }
});
