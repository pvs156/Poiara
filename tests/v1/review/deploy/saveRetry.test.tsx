// @vitest-environment jsdom
/** A save that didn't reach the account is tried again by itself, not only after the next edit. */
import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { useAccountSync } from "@/account/useAccountSync";
import { useAccount } from "@/account/useAccount";
import { useProject } from "@/model/store";
import { designWith } from "../../_kit/docs";
import { mount, type Mounted } from "../../_kit/render";
import { openDesign, prepareBrowser } from "../../_kit/screens";

function Sync() { useAccountSync(); return null; }
let m: Mounted;
let puts: (() => Response | Promise<Response>)[] = [];
let count = 0;
const ok = () => new Response(JSON.stringify({ updatedAt: "2026-12-22T10:00:00.000Z" }), { status: 200 });
const dropped = () => Promise.reject(new TypeError("Failed to fetch"));
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(async () => {
  prepareBrowser();
  openDesign(designWith(["clock"]));
  vi.useFakeTimers();
  count = 0;
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method !== "PUT") return new Response(JSON.stringify({ user: null }));
    count++;
    return (puts.shift() ?? ok)();
  }));
  m = await mount(<Sync />);
  await wait(10);
  act(() => useAccount.setState({ status: "signedIn", me: { id: "u1", passkeys: 1 }, sync: "saved" }));
});
afterEach(async () => { await m.unmount(); vi.useRealTimers(); vi.unstubAllGlobals(); useAccount.setState({ status: "signedOut", me: null, sync: "idle" }); });
const edit = () => act(() => useProject.getState().set({ prompt: "a clock, edited" }));

it("saves after a dropped request, with no further edit", async () => {
  puts = [dropped, ok];
  edit();
  await wait(1500);
  expect([count, useAccount.getState().sync]).toEqual([1, "offline"]);
  await wait(5000);
  expect([count, useAccount.getState().sync]).toEqual([2, "saved"]);
  await wait(120_000);
  expect(count).toBe(2);
});
it("notices the session has ended even when the first save after it was dropped", async () => {
  puts = [dropped, () => new Response("{}", { status: 401 })];
  edit();
  await wait(1500 + 5000);
  expect(useAccount.getState().status).toBe("signedOut");
  await wait(120_000);
  expect(count).toBe(2);
});
it("waits longer each time while saving keeps failing", async () => {
  puts = Array.from({ length: 9 }, () => dropped);
  edit();
  await wait(1500 + 5000 + 10_000 + 20_000);
  expect(count).toBe(4);
});
