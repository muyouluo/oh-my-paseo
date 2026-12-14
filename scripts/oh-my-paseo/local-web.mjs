// Serve only the local static export. Host connections and authentication stay with the app.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const express = createRequire(new URL("../../packages/server/package.json", import.meta.url))(
  "express",
);
const root = fileURLToPath(new URL("../../", import.meta.url));
const host = "127.0.0.1";
const port = 18372;
const address = `http://${host}:${port}/`;
const app = express();
app.disable("x-powered-by");

function currentSite() {
  const { revision } = JSON.parse(
    readFileSync(join(root, "packages/app/oh-my-paseo.json"), "utf8"),
  );
  if (!Number.isSafeInteger(revision) || revision < 1) throw new Error("Invalid build number");
  const dev = join(root, "artifacts", "oh-my-paseo-dev", "web");
  const directory = existsSync(join(dev, "oh-my-paseo.json"))
    ? dev
    : join(root, "artifacts", "oh-my-paseo-r" + revision, "web");
  const index = join(directory, "index.html");
  const info = join(directory, "oh-my-paseo.json");
  if (
    !existsSync(index) ||
    !existsSync(info) ||
    JSON.parse(readFileSync(info, "utf8")).revision !== revision
  ) {
    throw new Error("Build the local website first with scripts/oh-my-paseo/build.ps1 -Target Web");
  }
  const site = express.Router();
  site.use(express.static(directory, { cacheControl: false, redirect: false, dotfiles: "deny" }));
  site.get("*", (req, res) => {
    if (req.accepts("html") && !req.path.endsWith(".json")) res.sendFile(index);
    else res.sendStatus(404);
  });
  return { revision, site };
}
let current = currentSite();
app.use((req, res, next) => {
  if (req.headers.host !== `${host}:${port}`) return res.sendStatus(403);
  if (req.method !== "GET" && req.method !== "HEAD") return res.sendStatus(405);
  res.setHeader("Cache-Control", "no-store");
  if (req.path === "/oh-my-paseo.json" || req.path === "/") {
    try {
      const available = currentSite();
      if (available.revision > current.revision) current = available;
    } catch {
      // Keep the current site available until the next export is complete.
    }
  }
  current.site(req, res, next);
});
function ready() {
  console.log("Oh My Paseo R" + current.revision + "   " + address);
  if (process.argv.includes("--open"))
    spawn("explorer.exe", [address], { windowsHide: true, stdio: "ignore" }).unref();
}
app.listen(port, host, ready).on("error", async (error) => {
  if (error.code === "EADDRINUSE") {
    const response = await fetch(address + "oh-my-paseo.json", {
      redirect: "error",
      signal: AbortSignal.timeout(2500),
    });
    if (response.ok && (await response.json()).product === "Oh My Paseo") return ready();
  }
  console.error(error.message);
  process.exitCode = 1;
});
