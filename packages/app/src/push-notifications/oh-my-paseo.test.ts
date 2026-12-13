import { describe, expect, it, vi } from "vitest";
import { startPushNotifications, revokePushNotifications } from "./index.native";
import { startSubscription, revokeSubscription } from "./internal/subscriptions";
import type { PushNotificationClient } from "./internal/types";

vi.mock("@/constants/build-profile", () => ({ isOhMyPaseoBuild: true }));
vi.mock("./internal/subscriptions", () => ({
  startSubscription: vi.fn(),
  revokeSubscription: vi.fn(),
}));

describe("local mobile build", () => {
  it("does not ask for remote notification access or unregister upstream tokens", async () => {
    const client: PushNotificationClient = {
      isConnected: true,
      registerPushToken: vi.fn(),
      unregisterPushToken: vi.fn(),
      subscribeConnectionStatus: vi.fn(),
      getLastServerInfoMessage: vi.fn(),
    };
    const input = { serverId: "local", client };
    const stop = startPushNotifications(input);
    stop();
    await revokePushNotifications(input);
    expect(startSubscription).not.toHaveBeenCalled();
    expect(revokeSubscription).not.toHaveBeenCalled();
  });
});
