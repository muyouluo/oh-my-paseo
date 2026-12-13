// Allow for a drag handle, header, create buttons and the bottom safe area.
// The list can still scroll when accessibility text or a long title makes a row taller.
const SWITCHER_CHROME = 188;
const SESSION_ROW = 52;

export function sessionSheetSnapPoints(count: number, windowHeight: number): string[] {
  if (windowHeight <= 0) return ["60%", "90%"];
  const contentHeight = SWITCHER_CHROME + Math.max(1, count) * SESSION_ROW;
  const first = Math.ceil((100 * contentHeight) / windowHeight);
  return [`${Math.min(75, Math.max(26, first))}%`, "90%"];
}
