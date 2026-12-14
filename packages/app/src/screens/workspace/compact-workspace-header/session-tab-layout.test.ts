import { describe, expect, it } from "vitest";
import { sessionSheetSnapPoints } from "./session-tab-layout";

describe("compact workspace switcher", () => {
  it("fits the first detent to the visible sessions", () => {
    expect(sessionSheetSnapPoints(1, 844)).toEqual(["35%", "90%"]);
    expect(sessionSheetSnapPoints(2, 844)).toEqual(["41%", "90%"]);
    expect(sessionSheetSnapPoints(3, 844)).toEqual(["47%", "90%"]);
    expect(sessionSheetSnapPoints(5, 844)).toEqual(["60%", "90%"]);
  });

  it("reserves expansion space even with many sessions or a short screen", () => {
    expect(sessionSheetSnapPoints(3, 390)).toEqual(["75%", "90%"]);
    expect(sessionSheetSnapPoints(84, 920)).toEqual(["75%", "90%"]);
  });

  it("remains usable with no tabs, large screens and a pending first measurement", () => {
    expect(sessionSheetSnapPoints(0, 1050)).toEqual(["28%", "90%"]);
    expect(sessionSheetSnapPoints(1, 0)).toEqual(["60%", "90%"]);
  });
});
