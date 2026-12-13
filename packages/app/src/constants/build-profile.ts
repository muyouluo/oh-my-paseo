import Constants from "expo-constants";

/** Side-by-side desktop and phone package, updated only by a local build. */
export const isOhMyPaseoBuild =
  process.env.EXPO_PUBLIC_OH_MY_PASEO_BUILD === "1" ||
  Constants.expoConfig?.extra?.ohMyPaseoBuild === true;

/** F-Droid build without proprietary camera or notification dependencies. */
export const isFdroidBuild = Constants.expoConfig?.extra?.fdroidBuild === true;

/** Production-like Android build with local profiling enabled. */
export const isProfileBuild = Constants.expoConfig?.extra?.profileBuild === true;
