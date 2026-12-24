// @vitest-environment jsdom
/** /privacy says what the code does. When one of these changes, the page has to change with it. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AccountPanel } from "@/account/AccountPanel";
import { useAccount } from "@/account/useAccount";
import { DEFAULT_MODEL } from "@/ai/openrouter";
import PrivacyPage, { metadata } from "@/app/privacy/page";
import { FEATURES } from "@/catalog/features";
import { MAX_MESSAGES } from "@/chat/store";
import { mount, type Mounted } from "../v1/_kit/render";
import { prepareBrowser } from "../v1/_kit/screens";

let m: Mounted | null = null;
afterEach(async () => {
  await m?.unmount();
  m = null;
});
const text = async () => {
  m = await mount(<PrivacyPage />);
  return m.host.textContent!.replace(/\s+/g, " ");
};

describe("/privacy", () => {
  it("names everyone who is sent something, and what", async () => {
    const t = await text();
    expect(metadata.title).toMatch(/Privacy/);
    for (const who of ["Google", "Stripe", "OpenRouter", "Cloudflare", "Amazon", "AliExpress"]) expect(t).toContain(who);
    expect(DEFAULT_MODEL).toBe("deepseek/deepseek-v4.1-flash");
    expect(t).toContain("DeepSeek V4.1 Flash");
    expect(t).not.toContain("Anthropic");
  });
  it("covers each table of the database that holds something about a person", async () => {
    const t = await text();
    const sql = readdirSync("worker/migrations").map((f) => readFileSync(join("worker/migrations", f), "utf8")).join("\n");
    const tables = new Set([...sql.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map((x) => x[1]));
    const says: Record<string, RegExp | null> = {
      users: /random number/, passkeys: /public half of your passkey/, sessions: /signed in for 30 days/, auth_challenges: /five minutes/, designs: /Your projects/,
      bots: /Robots with voice or speech/, waitlist: /kit list/, rate: /network address/, google_accounts: /Google’s number for you and your email address/, google_trips: /five minutes, while you sign in/, free_places: /you have a free place and since when/, payments: /Stripe’s number for the payment, its amount and its date/, health: null, // no people in it
    };
    expect([...tables].sort()).toEqual(Object.keys(says).sort());
    for (const re of Object.values(says)) if (re) expect(t).toMatch(re);
    const cookies = readFileSync("worker/src/authSession.ts", "utf8");
    expect(cookies).toContain("SESSION_MS = 30 * 24 * 3600_000");
    expect(cookies.match(/_COOKIE = "/g)).toHaveLength(2);
    expect(t).toContain("two cookies");
    expect(t).toContain(`last ${MAX_MESSAGES} messages`);
  });
  it("has the short terms, and claims nothing nobody has checked", async () => {
    const t = await text();
    expect(t).toMatch(/Nobody has finished a robot from these designs yet/);
    expect(t).toMatch(/at your own risk/);
    expect(t).toMatch(/Check every wire .* before you connect power/);
    expect(t).not.toMatch(/—|\bis safe\b|\btested\b/);
  });
  it("sends questions to the public issues, with a warning about private details", async () => {
    const t = await text();
    expect(m!.host.querySelector('a[href="https://github.com/pvs156/Poiara/issues"]')).not.toBeNull();
    expect(t).toMatch(/Anyone can read .*private/);
    expect(t).not.toMatch(/[\w.]+@[\w.]+/);
  });
});

it("the voice and speech texts name no company the page doesn't", () => {
  for (const id of ["voice", "speech"] as const) expect(FEATURES[id].description).not.toMatch(/Anthropic|Claude/);
  expect(FEATURES.voice.description).toMatch(/Cloudflare.*OpenRouter/);
});

it("is one press away from the landing page's footer, signing in, and the builder's menu", async () => {
  prepareBrowser();
  const { SignInDialog } = await import("@/account/AccountButton");
  m = await mount(<SignInDialog onClose={() => {}} />);
  expect(m.host.querySelector('a[href="/privacy"]')?.textContent).toBe("Privacy and terms");
  expect(readFileSync("src/landing/Landing.tsx", "utf8")).toMatch(/<footer>[\s\S]*<Link href="\/privacy">Privacy and terms<\/Link>[\s\S]*<\/footer>/);
  const more = readFileSync("src/ui/shell/Topbar.tsx", "utf8");
  expect(more.indexOf('href="/privacy"')).toBeGreaterThan(more.indexOf("<AccountButton />"));
});

it("deleting the account says what happens to the kit list and the robots", async () => {
  prepareBrowser();
  const { DELETE_CONFIRM } = await import("@/account/AccountPanel");
  expect(DELETE_CONFIRM).toMatch(/kit list/);
  useAccount.setState({ status: "signedIn", me: { id: "me", passkeys: 2 } });
  m = await mount(<AccountPanel onClose={() => {}} />);
  expect(m.host.querySelector('a[href="/privacy"]')).not.toBeNull();
});
