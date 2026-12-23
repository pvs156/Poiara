import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { addAuthenticator, copyCredentials, removeAuthenticator, type Authenticator } from "./webauthn";
import { more, openMore } from "./panel";

const composer = (page: Page) => page.getByRole("textbox", { name: "Message Poiara" });
const designName = (page: Page) => page.getByTestId("design-name");
/** Starts the open (empty) design from a chat message: the sentence becomes its description and name. */
async function say(page: Page, text: string) {
  await composer(page).fill(text);
  await composer(page).press("Enter");
  await expect(page.getByRole("log", { name: "Chat" })).toContainText(text);
  await expect(designName(page)).toHaveText(text);
}
const header = (page: Page) => page.locator("header.topbar");
const signInDialog = (page: Page) => page.getByRole("dialog", { name: "Sign in to Poiara" });
const accountPanel = (page: Page) => page.getByRole("dialog", { name: "Your account" });
const myBots = (page: Page) => page.getByRole("dialog", { name: "Projects" });
const WARNING = "If you lose this device, you'll lose this account. Add a second passkey.";

/** Each context counts as its own visitor, so the 10-a-minute auth limit doesn't trip across tests. */
let visitor = 0;
/** The browser keeps a context until it is closed, and every page left open goes on drawing its 3D view: enough of them starve the next test's. */
const opened: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(opened.splice(0).map((c) => c.close()));
});
async function computer(browser: Browser): Promise<{ context: BrowserContext; page: Page; auth: Authenticator }> {
  const context = await browser.newContext({ extraHTTPHeaders: { "cf-connecting-ip": `10.0.${process.pid % 250}.${++visitor % 250}` } });
  opened.push(context);
  const page = await context.newPage();
  const auth = await addAuthenticator(page);
  await page.goto("/make");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(composer(page)).toBeVisible();
  return { context, page, auth };
}

async function createPasskey(page: Page) {
  await openMore(page);
  await header(page).getByRole("button", { name: "Sign in", exact: true }).click();
  await signInDialog(page).getByRole("button", { name: "Create a passkey" }).click();
  await openMore(page);
  await expect(header(page).getByRole("button", { name: "Account" })).toBeVisible();
}
async function signIn(page: Page) {
  await openMore(page);
  await header(page).getByRole("button", { name: "Sign in", exact: true }).click();
  await signInDialog(page).getByRole("button", { name: "Sign in with a passkey" }).click();
  await openMore(page);
  await expect(header(page).getByRole("button", { name: "Account" })).toBeVisible();
}
async function botNames(page: Page): Promise<string[]> {
  await openMore(page);
  await header(page).getByRole("button", { name: "Projects", exact: true }).click();
  const names = await myBots(page).locator(".bot-name").allTextContents();
  await myBots(page).getByRole("button", { name: "Close" }).click();
  return names;
}
async function me(page: Page) {
  return (await (await page.request.get("/api/me")).json()) as { user: { passkeys: number } | null };
}

test("a design follows a passkey to another computer", async ({ browser }) => {
  const a = await computer(browser);
  await say(a.page, "a lamp that nods");
  await createPasskey(a.page);
  await expect(a.page.getByTestId("sync-status")).toHaveText("Saved to your account");

  const b = await computer(browser);
  await copyCredentials(a.auth, b.auth);
  await signIn(b.page);
  await more(b.page, "Projects");
  const lamp = myBots(b.page).getByRole("listitem").filter({ hasText: "a lamp that nods" });
  await expect(lamp).toBeVisible();
  await lamp.getByRole("button", { name: "Open" }).click();
  await expect(designName(b.page)).toHaveText("a lamp that nods");
});

test("signing in keeps this browser's designs and uploads them as extras", async ({ browser }) => {
  const a = await computer(browser);
  await say(a.page, "a lamp that nods");
  await createPasskey(a.page);
  await expect(a.page.getByTestId("sync-status")).toHaveText("Saved to your account");

  const b = await computer(browser);
  await say(b.page, "a clock");
  await copyCredentials(a.auth, b.auth);
  await signIn(b.page);
  await expect(b.page.getByTestId("sync-status")).toHaveText("Saved to your account");
  await expect(designName(b.page)).toHaveText("a clock");
  expect(await botNames(b.page)).toEqual(expect.arrayContaining(["a lamp that nods", "a clock"]));

  // The clock reached the account too: A sees it after a reload.
  await a.page.reload();
  await openMore(a.page);
  await expect(header(a.page).getByRole("button", { name: "Account" })).toBeVisible();
  await expect(a.page.getByTestId("sync-status")).toHaveText("Saved to your account");
  expect(await botNames(a.page)).toEqual(expect.arrayContaining(["a lamp that nods", "a clock"]));
});

test("one passkey shows the warning until a second is added", async ({ browser }) => {
  const a = await computer(browser);
  await createPasskey(a.page);
  await openMore(a.page);
  await header(a.page).getByRole("button", { name: "Account" }).click();
  await expect(accountPanel(a.page)).toContainText(WARNING);
  await removeAuthenticator(a.auth);
  await addAuthenticator(a.page);
  await accountPanel(a.page).getByRole("button", { name: "Add another passkey" }).click();
  await expect(accountPanel(a.page)).toContainText("2 passkeys");
  await expect(accountPanel(a.page)).not.toContainText(WARNING);
  expect((await me(a.page)).user?.passkeys).toBe(2);
});

test("a closed passkey prompt changes nothing", async ({ browser }) => {
  const a = await computer(browser);
  await a.page.addInitScript(() => {
    navigator.credentials.create = () => Promise.reject(new DOMException("closed", "NotAllowedError"));
  });
  await a.page.reload();
  await openMore(a.page);
  await header(a.page).getByRole("button", { name: "Sign in", exact: true }).click();
  await signInDialog(a.page).getByRole("button", { name: "Create a passkey" }).click();
  await expect(signInDialog(a.page).getByRole("alert")).toHaveText("The passkey prompt was closed. Nothing changed.");
  await signInDialog(a.page).getByRole("button", { name: "Close" }).click();
  await openMore(a.page);
  await expect(header(a.page).getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  expect(await me(a.page)).toEqual({ user: null });
});

test("an unknown passkey is explained", async ({ browser }) => {
  const a = await computer(browser);
  await createPasskey(a.page);
  const b = await computer(browser);
  await copyCredentials(a.auth, b.auth);
  a.page.once("dialog", (d) => d.accept());
  await openMore(a.page);
  await header(a.page).getByRole("button", { name: "Account" }).click();
  await accountPanel(a.page).getByRole("button", { name: "Delete my account" }).click();
  await openMore(a.page);
  await expect(header(a.page).getByRole("button", { name: "Sign in", exact: true })).toBeVisible();

  await openMore(b.page);
  await header(b.page).getByRole("button", { name: "Sign in", exact: true }).click();
  await signInDialog(b.page).getByRole("button", { name: "Sign in with a passkey" }).click();
  await expect(signInDialog(b.page).getByRole("alert")).toHaveText("That passkey isn't linked to a Poiara account. Create a passkey instead.");
  expect(await me(b.page)).toEqual({ user: null });
});

test("sign out and delete my account", async ({ browser }) => {
  const a = await computer(browser);
  await say(a.page, "a lamp");
  await createPasskey(a.page);
  await expect(a.page.getByTestId("sync-status")).toHaveText("Saved to your account");

  await openMore(a.page);
  await header(a.page).getByRole("button", { name: "Account" }).click();
  await accountPanel(a.page).getByRole("button", { name: "Sign out" }).click();
  await openMore(a.page);
  await expect(header(a.page).getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  await expect(a.page.getByTestId("sync-status")).toHaveCount(0);
  expect(await botNames(a.page)).toContain("a lamp");

  await signIn(a.page);
  let confirmText = "";
  a.page.once("dialog", (d) => {
    confirmText = d.message();
    void d.accept();
  });
  await openMore(a.page);
  await header(a.page).getByRole("button", { name: "Account" }).click();
  await accountPanel(a.page).getByRole("button", { name: "Delete my account" }).click();
  await openMore(a.page);
  await expect(header(a.page).getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  expect(confirmText).toBe("Delete your account? Designs saved to it are deleted, with your place on the kit list if you joined while signed in, and your bots are unlinked. Designs in this browser stay.");
  expect(await me(a.page)).toEqual({ user: null });
  expect(await botNames(a.page)).toContain("a lamp");
});

test("an ended session falls back to signed out", async ({ browser }) => {
  const a = await computer(browser);
  await say(a.page, "a lamp");
  await createPasskey(a.page);
  await expect(a.page.getByTestId("sync-status")).toHaveText("Saved to your account");
  await a.context.clearCookies();
  await a.page.reload();
  await openMore(a.page);
  await expect(header(a.page).getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  await expect(designName(a.page)).toHaveText("a lamp");
  await expect(a.page.locator(".studio").getByRole("alert")).toHaveCount(0); // Next adds its own route-announcer alert outside the app
});

test("a session that ends while editing falls back to signed out", async ({ browser }) => {
  const a = await computer(browser);
  await say(a.page, "a lamp with a clock");
  await createPasskey(a.page);
  await expect(a.page.getByTestId("sync-status")).toHaveText("Saved to your account");
  await a.context.clearCookies();
  // an edit by hand: tick a feature in Adjust
  await more(a.page, "Adjust");
  await a.page.getByLabel("Animated face").check();
  await openMore(a.page);
  await expect(header(a.page).getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  await expect(a.page.getByTestId("sync-status")).toHaveCount(0);
  await expect(a.page.getByLabel("Animated face")).toBeChecked();
  await expect(designName(a.page)).toHaveText("a lamp with a clock");
  expect(await botNames(a.page)).toEqual(["a lamp with a clock"]);
});
