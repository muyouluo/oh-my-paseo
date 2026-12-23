import { isOhMyPaseoBuild } from "@/constants/build-profile";
import {
  startPushNotifications as start,
  revokePushNotifications as revoke,
} from "@/push-notifications";

// A local build has no Expo push project. Do not prompt or touch other builds' tokens.
export const startPushNotifications: typeof start = isOhMyPaseoBuild
  ? () => () => undefined
  : start;
export const revokePushNotifications: typeof revoke = isOhMyPaseoBuild
  ? async () => undefined
  : revoke;
