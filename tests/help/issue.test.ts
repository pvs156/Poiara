import { describe, expect, it } from "vitest";
import { browserName, issueText, issueUrl } from "@/help/issue";
import { answersFor, type Doing } from "@/help/answers";
import { REPO_URL } from "@/site";
import { designWith } from "../v1/_kit/docs";

const DOING: Doing[] = [undefined, "flash", "wifi", "test"];
const facts = { revision: "r0123abcd", firmware: "9f8e7d6", browser: "Chrome 143 on macOS" };

describe("the help request", () => {
  it("opens a new issue in the project's own repository, with what is shown", () => {
    const url = new URL(issueUrl(facts));
    expect(url.origin + url.pathname).toBe(`${REPO_URL}/issues/new`);
    expect(url.searchParams.get("body")).toBe(issueText(facts));
    expect(url.searchParams.get("title")).toBeTruthy();
  });
  it("carries the design's revision, the firmware version and the browser, and says it is public", () => {
    const text = issueText(facts);
    for (const x of Object.values(facts)) expect(text).toContain(x);
    expect(text).toMatch(/public/i);
  });
  it("leaves out what is not known", () => {
    expect(issueText({ revision: null, firmware: null, browser: "Safari 26 on macOS" })).not.toMatch(/null|revision|firmware/i);
  });
  it("names the browser and the system, and nothing else about the computer", () => {
    const ua = (s: string) => browserName(`Mozilla/5.0 (${s}`);
    expect(ua("Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36")).toBe("Chrome 143 on macOS");
    expect(ua("Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0")).toBe("Edge 143 on Windows");
    expect(ua("X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0")).toBe("Firefox 146 on Linux");
    expect(ua("iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1")).toBe("Safari 26 on iOS");
    expect(ua("Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36")).toBe("Chrome 143 on Android");
    expect(browserName("curl/8")).toBe("Unknown browser");
  });
});

describe("the answers before it", () => {
  const doc = designWith(["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"], "rounded-cube", "a secret plan");
  const words = (doing?: Doing) => JSON.stringify(answersFor(doc, doing));

  it("are few, and each has something to do", () => {
    for (const doing of DOING) {
      const list = answersFor(doc, doing);
      expect(list.length).toBeGreaterThan(0);
      expect(list.length).toBeLessThanOrEqual(4);
      for (const a of list) {
        expect(a.question).toBeTruthy();
        expect(a.fixes.length).toBeGreaterThan(0);
      }
    }
  });
  it("are about the step in hand", () => {
    expect(words("flash")).toMatch(/USB cable/);
    expect(words("wifi")).toMatch(/Wi-Fi/);
    expect(words("test")).toMatch(/servo/);
    expect(words()).not.toMatch(/servo/);
  });
  it("have no long dashes, and never the design's own words", () => {
    for (const doing of DOING) expect(words(doing)).not.toMatch(/—|secret plan/);
  });
  it("exist before there is a design", () => {
    expect(answersFor({ ...doc, parts: [], pins: [], features: [] }).length).toBeGreaterThan(0);
  });
});
