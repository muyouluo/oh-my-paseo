import type { Page } from "@playwright/test";

export async function enableRelayDesk(page: Page) {
  await page.addInitScript(() => {
    const key = "@paseo:app-settings";
    const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
    localStorage.setItem(
      key,
      JSON.stringify({ chatDisplay: "full", ...settings, relayDeskEnabled: true }),
    );
  });
}
