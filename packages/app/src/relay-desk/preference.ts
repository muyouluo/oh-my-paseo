import { APP_SETTINGS_KEY } from "@/hooks/use-settings/keys";

export const RELAY_KEY = "@oh-my-paseo:relay-desk";

interface Storage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

// Read the old field once. Never write to Paseo's settings or enable on malformed data.
export async function readRelayPreference(storage: Storage): Promise<boolean> {
  const saved = await storage.getItem(RELAY_KEY);
  if (saved !== null) return saved === "true";
  const legacy = await storage.getItem(APP_SETTINGS_KEY);
  if (!legacy) return false;
  let value: unknown;
  try {
    value = JSON.parse(legacy);
  } catch {
    return false;
  }
  if (typeof value !== "object" || !value || !("relayDeskEnabled" in value)) return false;
  const enabled = value.relayDeskEnabled === true;
  await storage.setItem(RELAY_KEY, String(enabled));
  return enabled;
}
