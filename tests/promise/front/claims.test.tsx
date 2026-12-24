// @vitest-environment jsdom
/** What the landing page says, held to the data it is about. */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
// The words React writes are what is held to the data here; the moving parts are tested in a browser.
vi.mock("@/landing/controller", () => ({ mountLanding: () => () => {} }));

import { TEMPLATES } from "@/catalog/templates";
import { applyEdits } from "@/chat/edits";
import { planEdits } from "@/chat/plan";
import { chatRules } from "@/chat/rules";
import { restyle } from "@/derive/design";
import { EXCLUSIONS } from "@/derive/resolve";
import { STYLES } from "@/geometry/styles";
import { needBed, needTime, solderFaq } from "@/landing/claims";
import { BODY_FIGURES, bedText } from "@/landing/figures";
import { Landing } from "@/landing/Landing";
import { STYLE_IDS } from "@/model/ids";
import { newProject } from "@/model/project";
import { EXAMPLE_SENTENCE, exampleProject } from "@/templates/example";
import { mount, type Mounted } from "../../v1/_kit/render";

let ui: Mounted | null = null;
afterEach(async () => {
  await ui?.unmount();
  ui = null;
});

describe("the example", () => {
  const doc = exampleProject();
  it("is what the app makes of that sentence", () => {
    const start = newProject(EXAMPLE_SENTENCE);
    const { edits } = planEdits(EXAMPLE_SENTENCE, start, chatRules(EXAMPLE_SENTENCE, start).edits, "rules");
    const made = applyEdits({ ...start, ...restyle(start, start.shell.styleId).patch }, edits).doc;
    for (const k of ["prompt", "features", "parts", "pins", "shell", "behavior"] as const) expect(doc[k], k).toEqual(made[k]);
    expect(doc.brief!.exclude).toEqual(made.brief!.exclude);
    expect(doc.brief!.rules.map((r) => r.ruleId)).toEqual(made.brief!.rules.map((r) => r.ruleId));
  });
  it("keeps the promise: a message on weekdays at 3 PM, and nothing that makes a sound", () => {
    expect(doc.behavior!.rules).toMatchObject([{ on: true, when: { kind: "at", time: "15:00", days: [1, 2, 3, 4, 5] }, do: [{ kind: "message", text: "Stretch" }] }]);
    expect(doc.parts.filter((p) => EXCLUSIONS.sound.parts.includes(p.partId))).toEqual([]);
  });
});

describe("the claims", () => {
  it("give each body its own bed size, never one for all", () => {
    for (const id of STYLE_IDS) expect(needBed()).toContain(`${bedText(BODY_FIGURES[id])} for the ${STYLES[id].name}`);
  });
  it("keep printing apart from hands-on time, both as estimates", () => {
    const { print, handsOn } = needTime();
    expect(print).toMatch(/5–20 h/);
    expect(print).toMatch(/estimate/);
    const all = TEMPLATES.map((t) => t.assemblyMinutes);
    expect(handsOn).toContain(`${Math.min(...all.map((r) => r.min))}–${Math.max(...all.map((r) => r.max))} minutes`);
    expect(handsOn).toMatch(/guess/);
    expect(handsOn).toMatch(/[Nn]obody has timed/);
  });
  it("the page says a preview is a preview: no blanket claim, and that nobody has built one", async () => {
    ui = await mount(<Landing />);
    const text = ui.host.textContent!;
    expect(text).not.toMatch(/afternoon|220|\btested\b|verified|qualified|under way|in progress/i);
    expect(text).toContain("nobody has finished a robot from these exact parts");
    for (const s of [needTime().print, needTime().handsOn, needBed(), solderFaq()]) expect(text).toContain(s);
  });
  it("the first screen sells the platform: no parts, prices, colours or examples to click", async () => {
    ui = await mount(<Landing />);
    const first = ui.host.querySelector("#make")!;
    expect(first.querySelectorAll("button")).toHaveLength(1);
    expect(first.textContent).not.toMatch(/\$|\bparts?\b|\bwires?\b/i);
    expect(ui.host.querySelector("h1")!.textContent).toBe("Idea to alive.");
  });
});
