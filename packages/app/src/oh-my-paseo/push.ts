import type {
  startPushNotifications as start,
  revokePushNotifications as revoke,
} from "@/push-notifications";

// Only selected for our native profile, which has no Expo push project.
export const startPushNotifications: typeof start = () => () => undefined;
export const revokePushNotifications: typeof revoke = async () => undefined;
