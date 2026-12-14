// Expo leaves the manifest and Apple home-screen metadata in public/ verbatim.
// Change the Oh My Paseo export only. Keep the stock website and native assets untouched.
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const assets = join(root, "packages/app/assets/images/oh-my-paseo");
const output = resolve(process.argv[2] ?? ".");
const manifestPath = join(output, "manifest.json");
const htmlPath = join(output, "index.html");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const html = await readFile(htmlPath, "utf8");
const name = "Oh My Paseo";
const color = "#1c1c1e";
if (!html.includes(`<title>${name}</title>`) || !html.includes("apple-mobile-web-app-title")) {
  throw new Error("Expected the Oh My Paseo Expo export in " + output);
}

function icon(file, size, maskable = false) {
  return sharp(join(assets, maskable ? "foreground.png" : "icon.png"))
    .flatten({ background: "#09070F" })
    .resize(size, size)
    .png()
    .toFile(join(output, file));
}

const icons = [];
for (const size of [192, 512]) {
  for (const maskable of [false, true]) {
    const file = `pwa-icon-${maskable ? "maskable-" : ""}${size}.png`;
    await icon(file, size, maskable);
    icons.push({
      src: "/" + file,
      sizes: `${size}x${size}`,
      type: "image/png",
      purpose: maskable ? "maskable" : "any",
    });
  }
}
await icon("apple-touch-icon.png", 180);
Object.assign(manifest, {
  name,
  short_name: "Oh My Paseo",
  theme_color: color,
  background_color: color,
  orientation: "any",
  icons,
});
await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
await writeFile(
  htmlPath,
  html
    .replace(/#181b1a/gi, color)
    .replace(/(<meta name="apple-mobile-web-app-title" content=")[^"]*"/, `$1${name}"`),
);
// The local web server discovers complete exports by this last file.
await writeFile(
  join(output, "oh-my-paseo.json"),
  await readFile(join(root, "packages/app/oh-my-paseo.json")),
);
