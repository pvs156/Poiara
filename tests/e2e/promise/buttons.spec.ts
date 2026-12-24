import { expect, test, type Page } from "@playwright/test";
import { designWith } from "../../v1/_kit/docs";
import { expectOpen, more, showPanel } from "../panel";
import { seedDesign } from "../v1/kit";

/** Every button on screen whose words are too close to the colour behind them. 3 is the least for bold or large text. */
const unreadable = (page: Page) =>
  page.evaluate(() => {
    const rgba = (c: string) => {
      const x = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      x.fillStyle = c;
      x.fillRect(0, 0, 1, 1);
      return [...x.getImageData(0, 0, 1, 1).data];
    };
    const light = ([r, g, b]: number[]) => [r, g, b].map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    const behind = (e: Element | null): number[] => {
      for (; e; e = e.parentElement) {
        const c = rgba(getComputedStyle(e).backgroundColor);
        if (c[3] > 200) return c;
      }
      return [255, 255, 255, 255];
    };
    return [...document.querySelectorAll<HTMLElement>("button, a.primary")]
      .filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.innerText.trim() && !(e as HTMLButtonElement).disabled)
      .flatMap((e) => {
        const [a, b] = [light(rgba(getComputedStyle(e).color)), light(behind(e))].sort((x, y) => y - x);
        const ratio = (a + 0.05) / (b + 0.05);
        return ratio < 3 ? [`${e.innerText.trim().slice(0, 40)} ${ratio.toFixed(1)}`] : [];
      });
  });

test("every button's words can be read against it, on each page and in each dialog", async ({ page }) => {
  await seedDesign(page, designWith(["clock", "face", "nod", "reminders"], "retro-tv", "a tv"));
  await expectOpen(page);
  const bad: Record<string, string[]> = {};
  const look = async (where: string) => {
    const found = await unreadable(page);
    if (found.length) bad[where] = found;
  };
  await look("Robot");
  for (const name of ["Behavior", "Simulate", "Parts", "Wiring", "Check", "Export", "Code"]) {
    await showPanel(page, name);
    await look(name);
  }
  await showPanel(page, "Bot");
  for (const name of ["Summary", "Adjust"]) {
    await more(page, name);
    await look(name);
  }
  await page.reload();
  for (const name of ["Library", "History", "Devices", "Workshop", "Projects", "Sign in"]) {
    await expectOpen(page);
    await more(page, name);
    await expect(page.getByRole("dialog").first()).toBeVisible();
    await look(name);
    await page.keyboard.press("Escape");
  }
  await page.locator(".mk-go").click();
  await look("Building");
  expect(bad).toEqual({});
});
