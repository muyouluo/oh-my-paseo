// Keep the fork's native identity independent of upstream version and signing settings.
const { revision } = require("../oh-my-paseo.json");

const images = "./assets/images/oh-my-paseo";
const packageId = "io.github.muyouluo.ohmypaseo";

function brandPlugin(entry) {
  if (!Array.isArray(entry)) return entry;
  const [name, options] = entry;
  switch (name) {
    case "expo-notifications":
      return [name, { ...options, icon: `${images}/notification.png`, color: "#5175EC" }];
    case "expo-splash-screen":
      return [
        name,
        {
          ...options,
          image: `${images}/splash.png`,
          imageWidth: 88,
          dark: { ...options.dark, backgroundColor: "#1c1c1e" },
        },
      ];
    default:
      return entry;
  }
}

module.exports = function applyOhMyPaseoConfig(config) {
  if (!Number.isSafeInteger(revision) || revision < 1 || revision > 2_098_999_999) {
    throw new Error("Invalid Oh My Paseo build number");
  }
  delete config.owner;
  delete config.extra.eas;
  delete config.ios.googleServicesFile;
  delete config.android.googleServicesFile;
  const icon = `${images}/icon.png`;
  return {
    ...config,
    name: "Oh My Paseo",
    slug: "oh-my-paseo",
    icon,
    scheme: "oh-my-paseo",
    ios: { ...config.ios, icon, bundleIdentifier: packageId },
    android: {
      ...config.android,
      package: packageId,
      adaptiveIcon: {
        backgroundColor: "#09070F",
        foregroundImage: `${images}/foreground.png`,
        monochromeImage: `${images}/monochrome.png`,
      },
      permissions: [...config.android.permissions, "android.permission.REQUEST_INSTALL_PACKAGES"],
      versionCode: 1_000_000 + revision,
    },
    web: { ...config.web, favicon: `${images}/favicon.png` },
    plugins: config.plugins.map(brandPlugin),
    extra: { ...config.extra, ohMyPaseoBuild: true },
  };
};
