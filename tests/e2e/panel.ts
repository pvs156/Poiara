/** Getting around the design tool: the robot and its code are in the bar, everything else is in More, at any width. */
import { expect, type Page } from "@playwright/test";

const view = (page: Page, name: string) => page.getByRole("group", { name: "View", exact: true }).getByRole("button", { name, exact: true });

/** Not by role: on a phone the views are hidden while a details page is open. */
const inside = (page: Page) => page.locator(".mk-views button", { hasText: "Inside" });

/** Opens the More menu, or leaves it open. */
export async function openMore(page: Page): Promise<void> {
  const button = page.getByRole("button", { name: "More", exact: true });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
}

/** Presses something in the More menu. */
export async function more(page: Page, name: string): Promise<void> {
  if (["Adjust", "Summary", "Build guide"].includes(name)) await expectOpen(page); // there once a robot is
  await openMore(page);
  await page.locator(".topbar-ext-items").getByRole("button", { name, exact: true }).click();
}

/** Shows the robot ("Bot"), its code ("Code"), or one of the details pages ("Parts", "Wiring", …). */
export async function showPanel(page: Page, name: string): Promise<void> {
  await expectOpen(page);
  const back = page.getByRole("button", { name: "Back to the robot" });
  // On a phone a details page covers the bar's views: back first.
  if ((name === "Bot" || name === "Code") && !(await view(page, "Robot").isVisible())) await back.click();
  if (name === "Bot") return view(page, "Robot").click();
  if (name === "Code") return view(page, "Code").click();
  const tab = page.getByRole("tab", { name, exact: true });
  // Between two details pages the tabs are right there; from the robot they are in More.
  if (await tab.isVisible()) await tab.click();
  else await more(page, name);
}

/** The place `name` opens in, to check it is showing. */
export const panel = (page: Page, name: string) => (name === "Bot" ? page.getByRole("region", { name: "Your robot" }) : name === "Code" ? page.getByRole("region", { name: "Code", exact: true }) : page.getByRole("tabpanel", { name, exact: true }));

/** Opens the build guide. */
export const openGuide = (page: Page): Promise<void> => more(page, "Build guide");

/** A design with parts is open. */
export const expectOpen = (page: Page) => expect(inside(page)).toBeEnabled();
/** Nothing has been designed yet. */
export const expectEmpty = (page: Page) => expect(inside(page)).toBeDisabled();
/** The robot itself is showing. */
export const expectRobot = (page: Page) => expect(view(page, "Robot")).toHaveAttribute("aria-pressed", "true");

/** What an empty project's chat says first. */
export const HELLO = "What should sit on your desk?";
/** Opens the ready designs from an empty project. */
export const openShelf = (page: Page) => page.getByRole("button", { name: "Start from a ready design" }).click();
