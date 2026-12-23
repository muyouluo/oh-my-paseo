import { describe, expect, it, vi } from "vitest";
import { APP_SETTINGS_KEY } from "@/hooks/use-settings/keys";
import { readRelayPreference, RELAY_KEY } from "./preference";

function preferences(legacy: string | null, current: string | null = null) {
  const store = new Map([
    [APP_SETTINGS_KEY, legacy],
    [RELAY_KEY, current],
  ]);
  return {
    getItem: vi.fn(async (key: string) => store.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
  };
}

describe("Relay Desk on this device", () => {
  it.each([null, "{", "null", "{}", '{"relayDeskEnabled":"true"}', '{"relayDeskEnabled":false}'])(
    "defaults to off for %s",
    async (input) => {
      expect(await readRelayPreference(preferences(input))).toBe(false);
    },
  );
  it("migrates an explicit opt-in without writing to the host app", async () => {
    const storage = preferences('{"relayDeskEnabled":true,"future":42}');
    expect(await readRelayPreference(storage)).toBe(true);
    expect(storage.setItem.mock.calls).toEqual([[RELAY_KEY, "true"]]);
    expect(await storage.getItem(APP_SETTINGS_KEY)).toBe('{"relayDeskEnabled":true,"future":42}');
  });
  it.each(["false", "undefined", "1"])(
    "honors a local opt-out or damaged value %s",
    async (value) => {
      const storage = preferences('{"relayDeskEnabled":true}', value);
      expect(await readRelayPreference(storage)).toBe(false);
      expect(storage.getItem.mock.calls).toEqual([[RELAY_KEY]]);
      expect(storage.setItem).not.toHaveBeenCalled();
    },
  );
  it("does not report a successful migration if saving failed", async () => {
    const storage = preferences('{"relayDeskEnabled":true}');
    storage.setItem.mockRejectedValueOnce(new Error("disk full"));
    await expect(readRelayPreference(storage)).rejects.toThrow("disk full");
  });
});
