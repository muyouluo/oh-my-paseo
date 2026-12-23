import { describe, expect, it } from "vitest";
import { filterSettingsSections, findSettingsSection } from "./section-search";

const local: Record<string, string> = {
  "settings.appearance.theme.title": "主题",
  "settings.general.language.label": "语言",
  "relayDesk.title": "接力工作台",
  "workbench.pairPhone": "配对手机",
  "devices.relay.title": "中继",
  "devices.title": "设备",
};
const translate = (key: string) => local[key] ?? "";
const devices = { id: "devices", labelKey: "devices.title" };
function matchesSettingsSection(query: string, item: typeof devices, t: typeof translate) {
  return filterSettingsSections(query, [item], t).length === 1;
}

describe("settings navigation filter", () => {
  it("keeps all entries for whitespace and supports localized labels and terms", () => {
    for (const q of [" ", "设备", "手机", "中继 配对", "ＤＥＶices 设备"]) {
      expect(matchesSettingsSection(q, devices, translate)).toBe(true);
    }
    expect(matchesSettingsSection("中继 通知", devices, translate)).toBe(false);
  });
  it("shows which control matched a search without leaking translation keys", () => {
    expect(findSettingsSection("设备 手机", devices, translate)).toEqual({ hint: "配对手机" });
    expect(findSettingsSection("手 机 中继", devices, translate)).toEqual({
      hint: "配对手机 · 中继",
    });
    expect(findSettingsSection("设备", devices, translate)).toEqual({});
    expect(findSettingsSection("pairing.scan", devices, (key) => key)).toBeNull();
  });
  it("locates nested controls using their visible name", () => {
    expect(matchesSettingsSection("主题", { id: "appearance", labelKey: "a" }, translate)).toBe(
      true,
    );
    for (const query of ["语言", "接力"]) {
      expect(matchesSettingsSection(query, { id: "general", labelKey: "b" }, translate)).toBe(true);
    }
    expect(
      matchesSettingsSection("agent profiles", { id: "agent-profiles", labelKey: "c" }, translate),
    ).toBe(true);
  });
});
