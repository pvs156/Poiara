// @vitest-environment jsdom
/** Signing out: done when the server says so. If it can't be done, the person is told that they are still signed in. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountPanel } from "@/account/AccountPanel";
import { designsApi, getMe } from "@/account/api";
import { notSaved, useAccount } from "@/account/useAccount";
import { newProject } from "@/model/project";
import { click, mount, type Mounted } from "../v1/_kit/render";

let m: Mounted | null = null;
const answer = (r: () => Response | Promise<Response>) => vi.stubGlobal("fetch", vi.fn(async () => r()));
beforeEach(() => useAccount.setState({ status: "signedIn", me: { id: "me", passkeys: 2 }, sync: "saved" }));
afterEach(async () => {
  await m?.unmount();
  m = null;
  vi.unstubAllGlobals();
});
const signOut = async () => {
  const onClose = vi.fn();
  m = await mount(<AccountPanel onClose={onClose} />);
  await click([...m.host.querySelectorAll("button")].find((b) => b.textContent === "Sign out"));
  return onClose;
};

describe("Sign out", () => {
  it.each([
    ["the server is busy", () => Response.json({ error: "slow down" }, { status: 429 })],
    ["the server is down", () => Response.json({ error: "unavailable" }, { status: 503 })],
    ["there is no network", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["something else answered", () => new Response("<html>Sign in to this Wi-Fi</html>")],
  ])("says so and can be tried again when %s", async (_, r) => {
    answer(r);
    const onClose = await signOut();
    expect(m!.host.querySelector("[role=alert]")?.textContent).toBe("Couldn't sign you out. You're still signed in. Try again.");
    expect(useAccount.getState().status).toBe("signedIn");
    expect(onClose).not.toHaveBeenCalled();
    answer(() => Response.json({ ok: true }));
    await click([...m!.host.querySelectorAll("button")].find((b) => b.textContent === "Sign out"));
    expect(useAccount.getState().status).toBe("signedOut");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("a session that had already ended is signed out", async () => {
    answer(() => Response.json({ error: "sign in" }, { status: 401 }));
    expect(await signOut()).toHaveBeenCalledTimes(1);
    expect(useAccount.getState().status).toBe("signedOut");
  });
});

describe("an answer that isn't the account's", () => {
  it.each(["<html>Sign in to this Wi-Fi</html>", "", "null", '"ok"'])("doesn't count as saved: %j", async (text) => {
    answer(() => new Response(text));
    const failed = await designsApi.put("a", { name: "a", doc: newProject("a"), baseUpdatedAt: null }).then(() => null, (e: unknown) => e);
    expect(failed).toBeInstanceOf(Error);
    expect(notSaved(failed)).toBe("offline");
    expect(await getMe()).toBeNull();
  });
});
