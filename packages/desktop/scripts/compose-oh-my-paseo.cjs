const path = require("node:path");
const { createRequire } = require("node:module");
const { build } = createRequire(path.resolve(__dirname, "../../app/package.json"))("esbuild");
const root = path.resolve(__dirname, "../dist");

// Bundle just the launch sequence. Resolve all other imports normally so
// workers, native dependencies and Electron's relative paths stay intact.
async function compose() {
  const bindings = new Map([
    ["./daemon/daemon-manager.js", "./oh-my-paseo-commands.js"],
    ["./features/auto-updater.js", "./oh-my-paseo-updater.js"],
  ]);
  const used = new Set();
  await build({
    absWorkingDir: root,
    entryPoints: ["oh-my-paseo.js"],
    outfile: "workbench.cjs",
    platform: "node",
    format: "cjs",
    bundle: true,
    plugins: [
      {
        name: "oh-my-paseo-desktop",
        setup(builder) {
          builder.onResolve({ filter: /.*/ }, (args) => {
            if (args.kind === "entry-point") return;
            if (args.importer === path.join(root, "oh-my-paseo.js") && args.path === "./main.js")
              return;
            if (args.importer === path.join(root, "main.js") && bindings.has(args.path)) {
              used.add(args.path);
              return { path: bindings.get(args.path), external: true };
            }
            return { path: args.path, external: true };
          });
        },
      },
    ],
  });
  if (used.size !== bindings.size) throw new Error("Paseo desktop startup imports changed");
}

module.exports = { compose };
