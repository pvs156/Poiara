/** The help request as it goes to GitHub: only what is listed here, so nothing of the design or the person slips in. Pure. */
import { REPO_URL } from "@/site";

export type HelpFacts = {
  /** The design's label (revisionOf): a hash, not its words. Null before there is a design. */
  revision: string | null;
  firmware: string | null;
  browser: string;
};

const BROWSERS: [string, RegExp][] = [["Edge", /Edg(?:A|iOS)?\/(\d+)/], ["Firefox", /(?:Firefox|FxiOS)\/(\d+)/], ["Chrome", /(?:Chrome|CriOS)\/(\d+)/], ["Safari", /Version\/(\d+).*Safari/]];
const SYSTEMS: [string, RegExp][] = [["iOS", /iPhone|iPad/], ["Android", /Android/], ["Windows", /Windows/], ["macOS", /Macintosh/], ["ChromeOS", /CrOS/], ["Linux", /Linux/]];

/** "Chrome 143 on macOS", from the user agent. */
export function browserName(userAgent: string): string {
  const browser = BROWSERS.map(([name, re]) => [name, userAgent.match(re)?.[1]]).find(([, version]) => version);
  const system = SYSTEMS.find(([, re]) => re.test(userAgent))?.[0];
  return browser ? `${browser.join(" ")}${system ? ` on ${system}` : ""}` : "Unknown browser";
}

export function issueText({ revision, firmware, browser }: HelpFacts): string {
  const facts = [revision && `Design revision: ${revision}`, firmware && `Firmware version: ${firmware}`, `Browser: ${browser}`].filter(Boolean);
  return `What did you do, and what happened?


This page is public. Leave out passwords, network names and addresses.

${facts.join("\n")}
`;
}

export const issueUrl = (facts: HelpFacts): string => `${REPO_URL}/issues/new?${new URLSearchParams({ title: "Help: ", body: issueText(facts) })}`;
