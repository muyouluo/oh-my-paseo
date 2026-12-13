const { readFileSync } = require("node:fs");
const path = require("node:path");
const { parse } = require("yaml");

// Local portable Windows package. Inherit all native-module pruning and ASAR rules.
const original = parse(readFileSync(path.join(__dirname, "electron-builder.yml"), "utf8"));
const productName = "Oh My Paseo";
const edition = process.env.OH_MY_PASEO_EDITION ?? "oh-my-paseo-r4";
if (!/^oh-my-paseo(?:-[a-z0-9]+)*$/i.test(edition)) throw new Error("Invalid Oh My Paseo edition");
module.exports = {
  ...original,
  appId: "io.github.muyouluo.ohmypaseo",
  productName,
  executableName: productName,
  extraMetadata: { productName, description: "Oh My Paseo desktop app" },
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
      ...original.win.extraResources,
      { from: "bin/paseo.cmd", to: "bin/ompaseo.cmd" },
    ],
    artifactName: "Oh-My-Paseo-${version}-${arch}.${ext}",
    icon: "assets/oh-my-paseo.ico",
    target: [{ target: "dir", arch: ["x64"] }],
  },
};
