import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { afterEach, expect, it, vi } from "vitest";
import contribute from "../index.server.js";
import { withImageProfile } from "./launch.js";

const directory = fileURLToPath(new URL("../", import.meta.url));
const homes: string[] = [];

afterEach(async () => {
  await Promise.all(homes.splice(0).map((home) => rm(home, { recursive: true, force: true })));
});

async function fixture() {
  const home = await mkdtemp(path.join(tmpdir(), "paseo dsh "));
  homes.push(home);
  await mkdir(path.join(home, "profiles", "acp"), { recursive: true });
  return { command: "dsh.cmd", args: ["--profile", "acp"], env: { DSH_HOME: home } };
}

it("selects the image-capable Flash entry at ACP startup without changing the user's model catalog", async () => {
  const launch = await fixture();
  const config = path.join(launch.env.DSH_HOME, "profiles", "acp", "cordis.patch.yml");
  const catalog = "- id: llm-pi-ai\n  config:\n    providers: {}\n";
  await writeFile(config, catalog);
  const patched = await withImageProfile(launch, directory);
  expect(patched.args).toEqual(["--profile", "acp", "--patch", expect.any(String)]);
  const patch = patched.args[3]!;
  expect(path.isAbsolute(patch)).toBe(true);
  expect(await readFile(patch, "utf8")).toMatch(
    /id: acp\s+config:\s+provider: deepseek-official\s+model: deepseek-flash\s*$/,
  );
  expect(patched.env).toBe(launch.env);
  expect(launch.args).toEqual(["--profile", "acp"]);
  expect(await readFile(config, "utf8")).toBe(catalog);
});

it.each(["profiles/acp/cordis.patch.yml", "cordis.patch.yml"])(
  "respects a custom ACP route in %s",
  async (file) => {
    const launch = await fixture();
    await writeFile(
      path.join(launch.env.DSH_HOME, file),
      '- id: "acp"\n  config:\n    provider: enterprise\n    model: private-model\n',
    );
    expect(await withImageProfile(launch, directory)).toBe(launch);
  },
);

it("leaves a custom executable, profile or explicit patch untouched", async () => {
  const launch = await fixture();
  for (const custom of [
    { ...launch, command: "custom-agent" },
    { ...launch, args: ["--profile", "enterprise"] },
    { ...launch, args: [...launch.args, "--patch", "custom.yml"] },
  ]) {
    expect(await withImageProfile(custom, directory)).toBe(custom);
  }
});

it("keeps the cached model list separate when a user supplies an ACP profile", async () => {
  const launch = await fixture();
  const registerProvider = vi.fn<PluginServerContext["registerProvider"]>();
  contribute({ pluginDirectory: directory, registerProvider });
  const [provider] = registerProvider.mock.calls[0]!;
  const options = { scope: "global" as const, launch };
  const before = await provider.getCatalogCacheKey!(options);
  expect(before).toBeTruthy();
  await writeFile(path.join(launch.env.DSH_HOME, "cordis.patch.yml"), "- id: acp\n  config: {}\n");
  expect(await provider.getCatalogCacheKey!(options)).not.toEqual(before);
});
