import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";

const main = vi.hoisted(() => ({ setPath: vi.fn() }));
vi.mock("electron", () => ({
  app: {
    getPath: () => "/profile",
    getName: () => "Oh My Paseo",
    isPackaged: true,
    setPath: main.setPath,
    setAppLogsPath: vi.fn(),
    setAppUserModelId: vi.fn(),
    on: vi.fn(),
  },
}));
vi.mock("./main.js", () => ({}));
vi.mock("./daemon/provider-installer.js", () => ({ providerEnvironment: () => ({}) }));
vi.mock("@getpaseo/server/daemon-files", () => ({ resolvePaseoHome: () => "/home" }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.clearAllMocks();
});

it.each([undefined, "/isolated"])(
  "preserves the updater's explicit profile override (%s)",
  async (override) => {
    vi.stubEnv("PASEO_TEST_APP_NAME", undefined);
    vi.stubEnv("OH_MY_PASEO_PREVIEW", undefined);
    vi.stubEnv("PASEO_ELECTRON_USER_DATA_DIR", override);
    await import("./oh-my-paseo.js");
    expect(main.setPath).toHaveBeenCalledWith(
      "userData",
      override ?? path.join("/profile", "Oh My Paseo"),
    );
    expect(process.env.PASEO_ELECTRON_USER_DATA_DIR).toBe(override);
  },
);
