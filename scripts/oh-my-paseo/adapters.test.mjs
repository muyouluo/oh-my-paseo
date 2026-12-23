import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import resolver from "../../packages/app/plugins/oh-my-paseo-resolver.cjs";
import { verifyAdapters } from "./adapters.mjs";
import { protectUpstream } from "./boundaries.mjs";

const root = new URL("../../", import.meta.url);
const src = fileURLToPath(new URL("packages/app/src/", root));

test("the allowlist cannot admit a change or deletion in a Paseo package", () => {
  for (const path of ["packages/app/src/index.ts", "plugins/sample/a.ts", "package-lock.json"]) {
    for (const mode of ["M", "D"]) {
      assert.throws(() => protectUpstream([mode + "\t" + path]), /must stay intact/);
    }
  }
});

test("the adapter audit detects an upstream consumer moving to another module", () => {
  assert.equal(verifyAdapters(), resolver.slots.length);
  assert.throws(
    () =>
      verifyAdapters((name) =>
        name.endsWith("turn-footer.tsx") ? "" : readFileSync(new URL(name, root), "utf8"),
      ),
    /import changed/,
  );
});

test("only the product profile binds slots, consistently across Metro's directory cache", () => {
  const stock = {
    resolver: { resolveRequest: (_context, filePath) => ({ type: "sourceFile", filePath }) },
  };
  assert.equal(resolver.withWorkbench(stock, {}), stock);
  for (const env of [{ APP_VARIANT: "oh-my-paseo" }, { EXPO_PUBLIC_OH_MY_PASEO_BUILD: "1" }]) {
    const { resolveRequest } = resolver.withWorkbench(stock, env).resolver;
    for (const [caller, target, adapter] of resolver.slots) {
      const original = join(src, target);
      const path = join(src, "oh-my-paseo", adapter);
      const resolve = (originModulePath) =>
        resolveRequest({ originModulePath }, original, "web").filePath;
      assert.equal(resolve(join(src, caller)), path);
      assert.equal(resolve(join(src, dirname(caller), "neighbor.ts")), path);
      assert.equal(resolve(path), original);
      assert.equal(resolve(join(src, "unrelated", "index.ts")), original);
    }
  }
});
