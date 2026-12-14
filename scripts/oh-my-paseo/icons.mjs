// Keep the approved tile and its optically adjusted small version editable.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import sharp from "sharp";

const root = fileURLToPath(new URL("../../packages/", import.meta.url));
const folder = join(root, "app/assets/images/oh-my-paseo");
const tile = await readFile(join(folder, "icon.svg"), "utf8");
const small = await readFile(join(folder, "icon-small.svg"), "utf8");

function render(svg, size) {
  return sharp(Buffer.from(svg), { density: 144 }).resize(size, size).png({ compressionLevel: 9 });
}

function layer(svg, css, background = "") {
  return svg.replace("</defs>", `<style>${css}</style></defs>${background}`);
}

// Leave clipping to the OS for iOS and adaptive Android launchers.
const square = layer(
  tile,
  "#tile { display:none }",
  '<rect width="700" height="700" fill="url(#surface)"/>',
);
const foreground = layer(tile, "#tile, #glow { display:none }");
const mono = layer(small, "#tile { display:none } path { stroke:white } circle { fill:white }");

// Keep the entire drawing within the central 66 dp of Android's 108 dp canvas.
function adaptive(svg) {
  return svg
    .replace('<g id="butterfly"', '<g transform="translate(126 126) scale(0.64)"><g id="butterfly"')
    .replace("</svg>", "</g></svg>");
}

function status(color) {
  // Replace the exclamation point's dot with the task indicator at favicon sizes.
  return layer(small, "#butterfly circle { display:none }").replace(
    "</svg>",
    `<circle cx="555" cy="555" r="118" fill="${color}" stroke="#09070F" stroke-width="24"/></svg>`,
  );
}

for (const [name, size, svg] of [
  ["icon", 1024, square],
  ["foreground", 1024, adaptive(foreground)],
  ["monochrome", 1024, adaptive(mono)],
  ["splash", 512, tile],
  ["favicon", 64, small],
  ["favicon-running", 64, status("#3b82f6")],
  ["favicon-attention", 64, status("#22c55e")],
  ["notification", 96, mono],
]) {
  const image = render(svg, size);
  if (name === "icon") image.removeAlpha();
  await image.toFile(join(folder, name + ".png"));
}

// Use PNG-backed icon entries so Explorer and the taskbar can choose a native density.
const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];
const images = await Promise.all(sizes.map((n) => render(n <= 32 ? small : tile, n).toBuffer()));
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
