/** Getting around the design tool at any width: below 640 px the tabs are in the list the bar's panel button opens. */
import type { Page } from "@playwright/test";

const openList = async (page: Page) => {
  if (page.viewportSize()!.width >= 640) return;
  const button = page.locator(".panel-pick > button");
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
};

/** Shows one panel ("Bot", "Parts", …). On a phone that also leaves the chat. */
export async function showPanel(page: Page, name: string): Promise<void> {
  await openList(page);
  await page.getByRole("tab", { name, exact: true }).click();
}

/** Opens the build guide, the last thing in the Build step. */
export async function openGuide(page: Page): Promise<void> {
  await openList(page);
  await page.getByRole("button", { name: "Build guide", exact: true }).click();
}
