const { readFileSync } = require("node:fs");
const path = require("node:path");
const { parse } = require("yaml");

// Local portable Windows package. Inherit all native-module pruning and ASAR rules.
const original = parse(readFileSync(path.join(__dirname, "electron-builder.yml"), "utf8"));
const productName = "Oh My Paseo";
const { revision } = require("../app/oh-my-paseo.json");
const edition = process.env.OH_MY_PASEO_EDITION ?? "oh-my-paseo-dev";
if (!/^oh-my-paseo(?:-[a-z0-9]+)*$/i.test(edition) || /^oh-my-paseo-r\d+$/i.test(edition)) {
  throw new Error("Invalid or reserved Oh My Paseo edition");
}
module.exports = {
  ...original,
  appId: "io.github.muyouluo.ohmypaseo",
  productName,
  executableName: productName,
  buildVersion: require("../app/package.json").version + "." + revision,
  beforePack: () => require("./scripts/compose-oh-my-paseo.cjs").compose(),
  extraMetadata: {
    main: "dist/workbench.cjs",
    productName,
    description: "Oh My Paseo desktop app",
  },
  electronDist: "../../node_modules/electron/dist",
  directories: { ...original.directories, output: `../../artifacts/${edition}/windows` },
  protocols: [{ name: "Oh My Paseo", schemes: ["oh-my-paseo"] }],
  publish: null,
  extraResources: original.extraResources.map((item) =>
    item.to === "app-dist" ? { ...item, from: "../../.dev/oh-my-paseo-ui/dist-electron" } : item,
  ),
  win: {
    ...original.win,
    extraResources: [
      ...original.win.extraResources.map((item) =>
        item.to === "bin/paseo.cmd" ? { from: "bin/ompaseo.cmd", to: item.to } : item,
      ),
      { from: "assets/oh-my-paseo.ico", to: "icon.ico" },
      { from: "../app/assets/images/oh-my-paseo/splash.png", to: "icon.png" },
      { from: "bin/ompaseo.cmd", to: "bin/ompaseo.cmd" },
      { from: "../../scripts/oh-my-paseo/windows/update-key.json", to: "update-key.json" },
    ],
    artifactName: "Oh-My-Paseo-${version}-${arch}.${ext}",
    icon: "assets/oh-my-paseo.ico",
    target: [{ target: "dir", arch: ["x64"] }],
  },
};
