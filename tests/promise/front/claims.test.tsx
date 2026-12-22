// @vitest-environment jsdom
/** What the landing page says, held to the data it is about. */
import { afterEach, describe, expect, it } from "vitest";
import { TEMPLATES } from "@/catalog/templates";
import { applyEdits } from "@/chat/edits";
import { planEdits } from "@/chat/plan";
import { chatRules } from "@/chat/rules";
import { restyle } from "@/derive/design";
import { EXCLUSIONS } from "@/derive/resolve";
import { STYLES } from "@/geometry/styles";
import { needBed, needTime } from "@/landing/claims";
import { BODY_FIGURES, bedText } from "@/landing/figures";
import { Sections } from "@/landing/Sections";
import { CHAPTERS, bodyOf, wordOf } from "@/landing/story";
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
    expect(print).toMatch(/5–21\.5 h/);
    expect(print).toMatch(/estimate/);
    const all = TEMPLATES.map((t) => t.assemblyMinutes);
    expect(handsOn).toContain(`${Math.min(...all.map((r) => r.min))}–${Math.max(...all.map((r) => r.max))} minutes`);
    expect(handsOn).toMatch(/guess/);
    expect(handsOn).toMatch(/[Nn]obody has timed/);
  });
  it("a body that can't nod isn't said to", () => {
    const build = CHAPTERS.find((c) => c.id === "build")!;
    expect(bodyOf(build, true)).toMatch(/nods/);
    expect(bodyOf(build, false)).not.toMatch(/nod/);
    expect(wordOf(CHAPTERS[0], false)).not.toBe("NOD");
  });
  it("the page makes no blanket claim, says Preview, and starts the example", async () => {
    ui = await mount(<Sections />);
    const text = ui.host.textContent!;
    expect(text).not.toMatch(/afternoon|220|tested|verified|qualified/i);
    const example = ui.host.querySelector("#example")!;
    for (const s of [EXAMPLE_SENTENCE, "Preview", "“Stretch” at 3 PM, Monday to Friday", "No buzzer and no speaker", "estimate", "Nobody has built this one yet"]) expect(example.textContent).toContain(s);
    const link = example.querySelector<HTMLAnchorElement>("a")!;
    expect(link.textContent).toBe("Start this Silent stretch TV");
    expect(link.getAttribute("href")).toBe("/make?start=silent-stretch-tv");
  });
});
