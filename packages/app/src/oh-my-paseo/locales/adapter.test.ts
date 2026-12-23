import { describe, expect, it } from "vitest";
import { adaptLocale } from "./adapter";
import { en as upstream } from "../../i18n/resources/en";
import { en } from "./en";

describe("client translations", () => {
  it("keeps new upstream entries and never writes to a shared dictionary", () => {
    const original = Object.freeze({
      group: Object.freeze({
        title: "Paseo",
        version: "Oh My Paseo {{version}}",
        newKey: "Future",
      }),
    });
    const merged = adaptLocale(original, { group: { title: "Custom" } });
    expect(merged.group).toEqual({
      title: "Custom",
      version: "Oh My Paseo {{version}}",
      newKey: "Future",
    });
    expect(original.group.title).toBe("Paseo");
  });

  it("keeps the stock app translation intact when loading the branded fallback", () => {
    expect(upstream.onboarding.title).toBe("Welcome to Paseo");
    expect(en.onboarding.title).toBe("Welcome to Oh My Paseo");
    expect(en.shell.commandCenter.placeholder).toBe(upstream.shell.commandCenter.placeholder);
    expect(en.relayDesk.title).toBe("Relay desk");
  });
});
