import React from "react";
import { page } from "vitest/browser";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import type { TurnSummaryItem } from "@/types/stream";
import { TurnSummaryLine } from "./summary-line";

beforeEach(async () => {
  vi.stubGlobal("React", React);
  await i18n.changeLanguage("zh-CN");
});
afterEach(async () => {
  cleanup();
  await i18n.changeLanguage("en");
  vi.unstubAllGlobals();
});

const narrow = { width: 320, padding: 16 };
const item: TurnSummaryItem = {
  id: "turn-summary:p",
  kind: "turn_summary",
  hostId: "p",
  expanded: false,
  timestamp: new Date(0),
  tools: {
    editedFileCount: 2,
    commandCount: 4,
    thoughtCount: 1,
    otherToolCount: 0,
    searchCount: 0,
    readFileCount: 0,
    paseoActions: {},
  },
  operationCount: 6,
  changes: [
    {
      id: "1",
      detail: {
        type: "edit",
        filePath: "C:\\demo\\src\\palette.ts",
        oldString: "before",
        newString: "revised",
      },
    },
    { id: "2", detail: { type: "write", filePath: "docs/notes.md", content: "Pending review" } },
  ],
};

it("reviews edits inline one at a time without opening the execution history", async () => {
  const toggle = vi.fn();
  const view = render(
    <div style={narrow}>
      <TurnSummaryLine item={item} onExpandedChange={toggle} />
    </div>,
  );
  const review = page.getByTestId("turn-review-changes");
  await expect.element(review).toHaveAttribute("aria-expanded", "false");
  expect(view.container.textContent).not.toContain("revised");
  await review.click();
  await expect.element(review).toHaveAttribute("aria-expanded", "true");
  expect(view.container.textContent).toContain("palette.ts");
  expect(view.container.textContent).toContain("before");
  expect(view.container.textContent).toContain("revised");
  expect(view.container.textContent).not.toContain("Pending review");
  await page.getByText("2. notes.md").click();
  expect(view.container.textContent).toContain("Pending review");
  expect(view.container.textContent).not.toContain("revised");
  await review.click();
  expect(view.queryByTestId("turn-change-0")).toBeNull();
  expect(toggle).not.toHaveBeenCalled();
  await review.click();
  await page.getByText("6 步操作").click();
  expect(toggle).toHaveBeenCalledWith("p", true);
  expect(view.queryByTestId("turn-change-0")).toBeNull();
});

const failed: TurnSummaryItem = { ...item, failedCount: 1, changes: undefined };

it("keeps a failure visible and avoids a review control when there is no preview", () => {
  const view = render(<TurnSummaryLine item={failed} onExpandedChange={vi.fn()} />);
  expect(view.container.textContent).toContain("1 步操作失败");
  expect(view.queryByTestId("turn-review-changes")).toBeNull();
});
