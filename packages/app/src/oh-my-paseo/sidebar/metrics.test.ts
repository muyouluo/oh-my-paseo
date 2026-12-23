import { describe, expect, it } from "vitest";
import { rowGeometry } from "./metrics";

describe("sidebar compatibility", () => {
  it("reads the original row dimensions", () => {
    expect(rowGeometry(14, { SIDEBAR_ROW_TITLE_LINE: 20, SIDEBAR_ROW_PADDING: 8 })).toEqual({
      titleLine: 20,
      rowPadding: 8,
    });
  });
  it("uses the current base font when the host supplies scalable dimensions", () => {
    expect(
      rowGeometry(18, {
        sidebarMetrics: (font) => ({ titleLine: font + 6, rowPadding: font / 2 }),
      }),
    ).toEqual({ titleLine: 24, rowPadding: 9 });
  });
});
