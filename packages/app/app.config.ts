import type { ConfigContext, ExpoConfig } from "expo/config";

const paseo: (context: ConfigContext) => ExpoConfig = require("./app.config.js");
const brand: (base: ExpoConfig) => ExpoConfig = require("./plugins/oh-my-paseo-config.js");

export default function configure(context: ConfigContext): ExpoConfig {
  const base = paseo(context);
  return process.env.APP_VARIANT === "oh-my-paseo" ? brand(base) : base;
}
