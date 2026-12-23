import { posix } from "node:path";
import { readFileSync } from "node:fs";
import resolver from "../../packages/app/plugins/oh-my-paseo-resolver.cjs";

const root = new URL("../../", import.meta.url);

// Only read candidate text. A merge rehearsal must never import code from the
// incoming revision. Type checking and real exports run separately in CI.
export function verifyAdapters(read = (name) => readFileSync(new URL(name, root), "utf8")) {
  const source = (name) => read("packages/app/src/" + name);
  for (const [caller, target, adapter] of resolver.slots) {
    const module = target.replace(/(?:\.native)?\.tsx?$/, "").replace(/\/index$/, "");
    const relative = posix.relative(posix.dirname(caller), module);
    const names = new Set(["@/" + module, relative.startsWith(".") ? relative : "./" + relative]);
    const imports = source(caller).matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*)["']([^"']+)["']/g);
    if (!Array.from(imports).some(([, name]) => names.has(name))) {
      throw new Error("Paseo import changed in " + caller + " for " + target);
    }
    source(target);
    source("oh-my-paseo/" + adapter);
  }
  const desktop = read("packages/desktop/src/main.ts");
  for (const input of ["./daemon/daemon-manager.js", "./features/auto-updater.js"]) {
    if (!desktop.includes(input)) throw new Error("Desktop entry no longer imports " + input);
  }
  return resolver.slots.length;
}
