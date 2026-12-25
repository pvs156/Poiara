/** A vague wish gets an offer with buttons, and the button carries it out. */
import { expect, test } from "@playwright/test";

for (const [name, viewport] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]] as const)
  test(`a wish that changed nothing is answered with something to press (${name})`, async ({ page }, info) => {
    let vague = false;
    await page.route("**/api/map", (r) => r.abort());
    await page.route("**/api/chat", (r) => (vague ? r.fulfill({ json: { source: "claude", reply: "I made it smaller!", edits: [] } }) : r.abort()));
    await page.setViewportSize(viewport);
    await page.goto("/make");
    const box = page.getByRole("textbox", { name: /Message Poiara/ });
    await box.fill("A cute robot that says good morning out loud at 8 am every day");
    await box.press("Enter");
    // The answer is all the next message needs. "Build the real one" also waits for the wires to be drawn in 3D, which
    // takes about half a minute on a machine with no graphics chip.
    await expect(page.locator(".msg.assistant").last()).toContainText("On show now");
    vague = true;
    await box.fill("she's a bit deaf so make it easier to notice");
    await box.press("Enter");
    const last = page.locator(".msg.assistant").last();
    await expect(last).toContainText("Which would you like?");
    await expect(last).not.toContainText("I made it smaller");
    const offers = last.getByRole("group", { name: "What next" });
    await expect(offers.getByRole("button")).toHaveText(["Repeat the message", "Make it yellow"]);
    await page.screenshot({ path: info.outputPath("offer.png") });
    await offers.getByRole("button", { name: "Make it yellow" }).click();
    await expect(page.locator(".msg.assistant").last()).toContainText("It is yellow now.");
    // The other idea belonged to that question: it goes once it has been answered.
    await expect(page.getByRole("button", { name: "Repeat the message" })).toHaveCount(0);
  });
