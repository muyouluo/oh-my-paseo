// Generate the local variant's launch icons from the exact path used by OhMyPaseoMark.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import sharp from "sharp";

const root = fileURLToPath(new URL("../../packages/", import.meta.url));
const folder = join(root, "app/assets/images/oh-my-paseo");
const mark = JSON.parse(await readFile(join(folder, "mark.json"), "utf8"));
const gradients = `<defs>
 <linearGradient id="tile" x1="0.24" y1="0" x2="0.62" y2="1">
  <stop stop-color="#45454b"/><stop offset="0.44" stop-color="#242427"/><stop offset="1" stop-color="#101013"/>
 </linearGradient>
 <linearGradient id="silver" x1="0.65" y1="0" x2="0.35" y2="1">
  <stop stop-color="#ffffff"/><stop offset=".65" stop-color="#f4f4f7"/><stop offset="1" stop-color="#d3d3db"/>
 </linearGradient>
 <linearGradient id="rim" x1="0" y1="0" x2=".2" y2=".95">
  <stop stop-color="#bdbdc8"/><stop offset=".46" stop-color="#6b6b74"/><stop offset=".99" stop-color="#414144"/>
 </linearGradient>
</defs>`;

function icon(size, scale, style = "tile") {
  const tile =
    style === "tile"
      ? `<rect x="0.12" y="0.12" width="23.76" height="23.76" rx="5.54" fill="url(#tile)" stroke="url(#rim)" stroke-width=".24"/>`
      : "";
  const full = style === "full" ? '<rect width="24" height="24" fill="url(#tile)"/>' : "";
  const fill = style === "mono" ? "white" : "url(#silver)";
  const adjust = 12 * (1 - scale);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 24 24">${gradients}${tile}${full}<g transform="translate(${adjust} ${adjust}) scale(${scale})"><path d="${mark.path}" fill="${fill}" fill-rule="evenodd"/></g></svg>`;
  const raster = sharp(Buffer.from(svg)).resize(size, size);
  return (full ? raster.removeAlpha() : raster).png({ compressionLevel: 9 });
}

for (const [name, size, scale, style] of [
  ["icon", 1024, 0.79, "full"],
  ["foreground", 1024, 0.625, "adaptive"],
  ["monochrome", 1024, 0.625, "mono"],
  ["splash", 512, 0.79, "tile"],
  ["favicon", 64, 0.82, "tile"],
  ["notification", 96, 1, "mono"],
])
  await icon(size, scale, style).toFile(join(folder, name + ".png"));

// Use PNG-backed icon entries so Explorer and the taskbar can choose a native density.
const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];
const images = await Promise.all(sizes.map((n) => icon(n, n <= 24 ? 0.855 : 0.79).toBuffer()));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
for (const [i, png] of images.entries()) {
  const j = 6 + 16 * i;
  header[j] = sizes[i] & 255;
  header[j + 1] = sizes[i] & 255;
  header.writeUInt16LE(1, j + 4);
  header.writeUInt16LE(32, j + 6);
  header.writeUInt32LE(png.length, j + 8);
  header.writeUInt32LE(offset, j + 12);
  offset += png.length;
}
await writeFile(join(root, "desktop/assets/oh-my-paseo.ico"), Buffer.concat([header, ...images]));
