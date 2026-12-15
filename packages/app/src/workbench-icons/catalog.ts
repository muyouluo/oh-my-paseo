// atlas.png is a 10-column sheet. Existing keys survive additions and theme changes.
export const collections = {
  bloom:
    "sunflower cherry-blossom hibiscus tulip rose lotus blossom hyacinth bouquet rosette four-leaf-clover seedling herb maple-leaf glowing-star sparkles shooting-star star eight-pointed-star dizzy".split(
      " ",
    ),
  forest:
    "fox butterfly owl lady-beetle mushroom chipmunk rabbit-face bear koala panda raccoon hedgehog deer bird frog turtle honeybee boar wolf mouse-face".split(
      " ",
    ),
  cosmos:
    "rocket ringed-planet milky-way telescope satellite flying-saucer comet sun full-moon-face crescent-moon alien alien-monster globe-showing-americas satellite-antenna high-voltage rainbow sun-behind-cloud first-quarter-moon-face snowflake fire".split(
      " ",
    ),
  quest:
    "dragon unicorn woman-fairy magic-wand crystal-ball crown castle gem-stone scroll key compass world-map shield crossed-swords eagle bat parrot man-mage ghost woman-genie".split(
      " ",
    ),
  ocean:
    "tropical-fish dolphin octopus whale crab jellyfish coral shrimp lobster seal blue-heart blowfish spiral-shell shark water-wave penguin spouting-whale anchor sailboat fish".split(
      " ",
    ),
  pixel:
    "video-game robot strawberry red-apple cherries watermelon avocado hamburger french-fries pizza doughnut shortcake ice-cream red-heart green-heart star-struck game-die headphone cat-face dog-face".split(
      " ",
    ),
  geometry:
    "motif-1 motif-2 motif-3 motif-4 motif-5 motif-6 motif-7 motif-8 motif-9 motif-10 motif-11 motif-12 motif-13 motif-14 motif-15 motif-16 motif-17 motif-18 motif-19 motif-20".split(
      " ",
    ),
};
export type IconTheme = "mixed" | keyof typeof collections;
export const themes: IconTheme[] = [
  "mixed",
  "bloom",
  "forest",
  "cosmos",
  "quest",
  "ocean",
  "geometry",
  "pixel",
];
export const symbols = Object.values(collections).flat();
const symbolNames = new Set(symbols);

// Read the old outline names without rewriting saved workspace metadata. Icons already
// present in the atlas (rocket, compass, etc.) keep their names.
const legacyWorkspaceIcons = new Map([
  ["flower", "blossom"],
  ["sprout", "seedling"],
  ["leaf", "maple-leaf"],
  ["trees", "herb"],
  ["mountain", "sun-behind-cloud"],
  ["feather", "bird"],
  ["orbit", "ringed-planet"],
  ["moon", "crescent-moon"],
  ["map", "world-map"],
  ["flag", "castle"],
  ["gem", "gem-stone"],
  ["waves", "water-wave"],
  ["ship", "sailboat"],
  ["gamepad", "video-game"],
  ["code", "motif-12"],
  ["cpu", "robot"],
  ["terminal", "motif-19"],
  ["box", "game-die"],
  ["hexagon", "motif-17"],
  ["layers", "motif-7"],
  ["triangle", "motif-16"],
  ["git-branch", "motif-14"],
  ["folder", "scroll"],
  ["flask-conical", "crystal-ball"],
]);

export function isTheme(value: unknown): value is IconTheme {
  return typeof value === "string" && themes.some((key) => key === value);
}
export function optionsFor(theme: IconTheme) {
  return theme === "mixed" ? symbols : collections[theme];
}
export function chooseSymbol(
  options: string[],
  used: ReadonlySet<string>,
  seed: string,
  previous?: string,
) {
  const available = options.filter((key) => key !== previous && !used.has(key));
  const pool = available.length ? available : options.filter((key) => key !== previous);
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  return pool[(hash >>> 0) % pool.length] ?? options[0]!;
}
export const iconKey = "ohMyPaseoIcon";
export const assignedKey = "ohMyPaseoInitialIcon";
export function storedSymbol(metadata: Record<string, unknown> | undefined, workspace = false) {
  for (const key of [metadata?.[iconKey], metadata?.[assignedKey]]) {
    if (typeof key !== "string") continue;
    if (symbolNames.has(key)) return key;
    if (workspace && legacyWorkspaceIcons.has(key)) return legacyWorkspaceIcons.get(key)!;
  }
  return null;
}
// Resolve pending siblings as a batch, so concurrent mounts never race for the same slot.
export function allocateSymbols(
  entries: readonly { id: string; metadata?: Record<string, unknown> }[],
  theme: IconTheme,
  workspace = false,
) {
  const assignments = new Map<string, string>();
  const used = new Set<string>();
  for (const entry of entries) {
    const icon = storedSymbol(entry.metadata, workspace);
    if (icon) {
      assignments.set(entry.id, icon);
      used.add(icon);
    }
  }
  for (const { id } of entries) {
    if (assignments.has(id)) continue;
    const key = chooseSymbol(optionsFor(theme), used, id);
    assignments.set(id, key);
    used.add(key);
  }
  return assignments;
}
