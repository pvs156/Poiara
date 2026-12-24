/** The 3D view draws when something changes, and not all the time: a guide stays open for hours, often on a phone. */
import { test, expect, type Page } from "@playwright/test";
import { deriveFor } from "../../src/derive/design";
import { buildGuide } from "../../src/guide/steps";
import { savePosition } from "../../src/commission/resume";
import { newProject, type ProjectDoc } from "../../src/model/project";
import { openGuide } from "./panel";
import { seedDesign } from "./v1/kit";

const start = newProject("a desk bot");
const doc: ProjectDoc = { ...start, ...deriveFor(start, ["clock", "face", "reminders", "alarm-sound", "dismiss-button"], "rounded-cube").patch };

/** Counts the pictures of the guide's and the Test tab's 3D view: frames in which one of them drew something. */
const counting = (page: Page) =>
  page.addInitScript(() => {
    const w = Object.assign(window, { drawn: 0 });
    let counted = false;
    const proto = WebGL2RenderingContext.prototype;
    for (const name of ["drawElements", "drawArrays"] as const) {
      const real = proto[name] as (...a: unknown[]) => void;
      (proto as unknown as Record<string, unknown>)[name] = function (this: WebGL2RenderingContext, ...a: unknown[]) {
        if (!counted && (this.canvas as HTMLCanvasElement).closest(".guide-stage, .sim-head")) {
          counted = true;
          w.drawn++;
          queueMicrotask(() => (counted = false));
        }
        return real.apply(this, a);
      };
    }
  });
const drawn = (page: Page) => page.evaluate(() => (window as unknown as { drawn: number }).drawn);
const during = async (page: Page, ms: number) => {
  const from = await drawn(page);
  await page.waitForTimeout(ms);
  return (await drawn(page)) - from;
};

test("the guide's 3D view rests once it is drawn, and wakes for the next wire and for a drag", async ({ page }) => {
  await counting(page);
  const steps = buildGuide(doc);
  const wiring = steps.findIndex((s) => s.id.startsWith("wire-"));
  await seedDesign(page, { ...doc, ...savePosition(doc, wiring, 0) } as ProjectDoc);
  await openGuide(page);
  const canvas = page.locator(".guide-stage canvas");
  await expect(page.locator(".model-status")).toHaveCount(0, { timeout: 90_000 });
  await expect.poll(() => during(page, 1500), { timeout: 60_000 }).toBe(0);

  const before = await canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  await page.locator(".panel-nav").getByRole("button", { name: "Next" }).click();
  await expect.poll(() => canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL())).not.toBe(before);
  await expect.poll(() => during(page, 1500), { timeout: 60_000 }).toBe(0);

  const still = await canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  const b = (await canvas.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 90, b.y + b.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL())).not.toBe(still);
  await expect.poll(() => during(page, 1500), { timeout: 60_000 }).toBe(0);
});

test("the head in the Test tab rests while nothing plays", async ({ page }) => {
  await counting(page);
  await seedDesign(page, { ...start, ...deriveFor(start, ["clock", "face", "nod"], "rounded-cube").patch }, { tab: "simulate" });
  await expect(page.locator(".sim-head canvas")).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => drawn(page), { timeout: 60_000 }).toBeGreaterThan(0);
  await expect.poll(() => during(page, 1500), { timeout: 60_000 }).toBe(0);
});
