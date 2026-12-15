import { describe, it, expect } from "vitest";
import { parseCuratedCatalog } from "./curated";
const item = {
  id: "winter",
  name: "Winter",
  summary: "Frost",
  path: "themes/winter",
  preview: "snow.gif",
};
describe("curated plugins", () => {
  it("derives the source and preview from the repository", () => {
    const result = parseCuratedCatalog({
      version: 1,
      plugins: [{ ...item, source: "somewhere else" }],
    });
    expect(result[0].source).toBe("github:muyouluo/oh-my-paseo-plugins:themes/winter");
    expect(result[0].previewUrl).toBe(
      "https://raw.githubusercontent.com/muyouluo/oh-my-paseo-plugins/main/themes/winter/snow.gif",
    );
  });
  it("rejects unsupported catalogs and escaping subpaths", () => {
    for (const plugins of [
      [item, item],
      [{ ...item, path: "../evil" }],
      [{ ...item, path: "themes/evil#main" }],
      [{ ...item, preview: "https://example.org/tracker.gif" }],
    ]) {
      expect(() => parseCuratedCatalog({ version: 1, plugins })).toThrow();
    }
    expect(() => parseCuratedCatalog({ version: 2, plugins: [item] })).toThrow();
  });
});
