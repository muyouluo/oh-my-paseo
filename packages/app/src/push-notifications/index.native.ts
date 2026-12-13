import { isOhMyPaseoBuild } from "@/constants/build-profile";
import { revokeSubscription, startSubscription } from "./internal/subscriptions";
import type { RevokePushNotificationsInput, StartPushNotificationsInput } from "./internal/types";

export function startPushNotifications(input: StartPushNotificationsInput): () => void {
  // The local variant has no Expo push project. Do not prompt for a permission it cannot use.
  if (isOhMyPaseoBuild) return () => undefined;
  return startSubscription(input);
}

export function revokePushNotifications(input: RevokePushNotificationsInput): Promise<void> {
  if (isOhMyPaseoBuild) return Promise.resolve();
  return revokeSubscription(input).catch((error) => {
    console.warn("[PushNotifications] Failed to remove local push subscription", error);
  });
}
