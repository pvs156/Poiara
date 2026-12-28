/** "Change this one, leave that one alone": the reminder a person protects is never the one that changes. */
import { describe, expect, it } from "vitest";
import { applyEdits, type Edit } from "@/chat/edits";
import { planEdits } from "@/chat/plan";
import { chatRules } from "@/chat/rules";
import { deriveFor } from "@/derive/design";
import { STYLES } from "@/geometry/styles";
import { newProject, type ProjectDoc } from "@/model/project";
import type { Rule } from "@/model/v1/behavior";

const at = (id: string, text: string, time: string, days: number[], on = true): Rule => ({ id, on, when: { kind: "at", days, time }, do: [{ kind: "message", text }] });
const STRETCH = at("stretch", "Stretch", "16:30", [2, 4]);
const PLANTS = at("plants", "Water plants", "08:00", [6]);
const LUNCH = at("lunch", "Lunch", "12:00", [1, 2, 3, 4, 5]);
const DRINK = at("drink", "Drink water", "10:00", [1, 2, 3, 4, 5]);

const base = (() => {
  const d = newProject("desk bot");
  const s: ProjectDoc = { ...d, region: "US", shell: { styleId: "retro-tv", params: { ...STYLES["retro-tv"].defaults } } };
  return { ...s, ...deriveFor(s, ["clock", "face"], "retro-tv").patch } as ProjectDoc;
})();
const withRules = (rules: Rule[]): ProjectDoc => ({ ...base, behavior: { ...base.behavior, version: 1, rules } as ProjectDoc["behavior"] });

const line = (r: Rule) => `${r.id} ${r.when.kind === "at" ? `${r.when.time} ${r.when.days.join("")}` : r.when.kind}${r.on ? "" : " off"}`;
const S = line(STRETCH), P = line(PLANTS), L = line(LUNCH), D = line(DRINK);

function run(message: string, rules: Rule[], source: "claude" | "rules" = "rules", proposed?: Edit[]) {
  const doc = withRules(rules);
  const plan = planEdits(message, doc, proposed ?? chatRules(message, doc).edits, source);
  const after = applyEdits(doc, plan.edits).doc;
  return { plan, after, lines: (after.behavior?.rules ?? []).map(line) };
}
/** A model that gets it exactly wrong: it moves and removes the protected one. */
const wrongModel = (kept: Rule): Edit[] => [
  { kind: "set_rule", id: kept.id, on: true, when: { kind: "at", days: [0, 1, 2, 3, 4, 5, 6], time: "17:00" }, do: kept.do },
  { kind: "remove_rule", id: kept.id },
];

const ORDERS: [say: string, after: string[]][] = [
  ["change only the stretch reminder to 5 pm", ["stretch 17:00 24"]],
  ["move stretch to 5 pm", ["stretch 17:00 24"]],
  ["move the stretch reminder an hour later", ["stretch 17:30 24"]],
  ["change stretch to Mondays", ["stretch 16:30 1"]],
  ["pause the stretch reminder", ["stretch 16:30 24 off"]],
  ["remove the stretch reminder", []],
];
const KEEPS = [
  "leave Water plants alone",
  "leave the water plants reminder as it is",
  "keep Water plants",
  "keep the water plants one the same",
  "keep Water plants at 8 am",
  "do not change Water plants",
  "don't touch the water plants reminder",
  "don’t move the plants one",
  "Water plants stays the same",
  "the water plants reminder should stay as is",
  "Water plants is fine as it is",
  "leave the other one alone",
  "leave the 8 am one alone",
];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

describe("an order beside a reminder to leave alone", () => {
  for (const [order, after] of ORDERS)
    for (const keep of KEEPS)
      for (const said of [`${cap(order)}. ${cap(keep)}.`, `${order} but ${keep}`, `${order} and ${keep}`, ...(/other/.test(keep) ? [] : [`${cap(keep)}. ${cap(order)}.`, `${keep}, ${order}`])])
        it(said, () => {
          expect(run(said, [STRETCH, PLANTS]).lines).toEqual([...after, P]);
          expect(run(said, [PLANTS, STRETCH], "claude", wrongModel(PLANTS)).lines).toEqual([P, ...after]);
        });
});

describe("other ways to say it", () => {
  const cases: [string, Rule[], string[]][] = [
    ["Change stretch, not water plants, to 5 pm", [STRETCH, PLANTS], ["stretch 17:00 24", P]],
    ["Move stretch not water plants to 5 pm", [STRETCH, PLANTS], ["stretch 17:00 24", P]],
    ["Move stretch an hour later, not water plants", [STRETCH, PLANTS], ["stretch 17:30 24", P]],
    ["Stretch at 5 pm instead, water plants stays the same", [STRETCH, PLANTS], ["stretch 17:00 24", P]],
    ["Move the 4:30 one to 5 pm and leave the 8 am one alone", [STRETCH, PLANTS], ["stretch 17:00 24", P]],
    ["Move stretch to 5 pm without changing water plants", [STRETCH, PLANTS], ["stretch 17:00 24", P]],
    ["leave water plants alone change stretch to 5 pm", [STRETCH, PLANTS], ["stretch 17:00 24", P]],
    ["Leave water plants alone and move the other one to 5 pm", [STRETCH, PLANTS], ["stretch 17:00 24", P]],
    ["Can you move stretch to 5 pm but leave water plants alone?", [STRETCH, PLANTS], ["stretch 17:00 24", P]],
    ["I don't want water plants to change. Move stretch to 5 pm.", [STRETCH, PLANTS], ["stretch 17:00 24", P]],
    ["Remove everything except water plants", [STRETCH, PLANTS, LUNCH], [P]],
    ["Remove all reminders except water plants", [STRETCH, PLANTS, LUNCH], [P]],
    ["Delete all the reminders but keep lunch and water plants", [STRETCH, PLANTS, LUNCH], [P, L]],
    ["Remove stretch but leave water plants and lunch alone", [STRETCH, PLANTS, LUNCH], [P, L]],
    ["Remove stretch. Don't touch lunch or water plants.", [STRETCH, PLANTS, LUNCH], [P, L]],
    ["Move stretch to 5 pm, lunch and water plants stay the same", [STRETCH, PLANTS, LUNCH], ["stretch 17:00 24", P, L]],
    ["Move stretch to 5 pm and leave the rest alone", [STRETCH, PLANTS, LUNCH], ["stretch 17:00 24", P, L]],
    ["Move stretch to 5 pm. Don't change anything else.", [STRETCH, PLANTS, LUNCH], ["stretch 17:00 24", P, L]],
    ["Remove stretch and water plants is good where it sits", [STRETCH, PLANTS], [P]],
    // names that share a word
    ["Move drink water to 11 am. Leave water plants alone.", [DRINK, PLANTS], ["drink 11:00 12345", P]],
    ["Move water plants to 9 am. Leave drink water alone.", [DRINK, PLANTS], [D, "plants 09:00 6"]],
    ["Remove drink water, keep water plants", [DRINK, PLANTS], [P]],
    // the message has order words in it
    ["Move Leave for work to 9 am", [at("leave", "Leave for work", "08:30", [1]), PLANTS], ["leave 09:00 1", P]],
    ["Change the leave reminder to 9 am", [at("leave", "Leave for work", "08:30", [1]), PLANTS], ["leave 09:00 1", P]],
    ["Move stretch to 5 pm. Leave Leave for work alone.", [STRETCH, at("leave", "Leave for work", "08:30", [1])], ["stretch 17:00 24", "leave 08:30 1"]],
    ["Move don't touch the stove to 7 pm", [at("stove", "Don't touch the stove", "18:00", [1]), PLANTS], ["stove 19:00 1", P]],
    // "keep" that is part of the change, not against it
    ["Keep the stretch reminder but move it to 5 pm", [STRETCH, PLANTS], ["stretch 17:00 24", P]],
    // only one there is
    ["Move the reminder to 5 pm and leave everything else the same", [STRETCH], ["stretch 17:00 24"]],
  ];
  for (const [said, rules, lines] of cases) it(said, () => expect(run(said, rules).lines).toEqual(lines));
});

describe("found in review", () => {
  const PT = at("pt", "PT", "07:00", [1]);
  const DROP = at("drop", "💧", "15:00", [1]);
  const CAT = at("cat", "Feed the cat", "07:00", [1]);
  const two = [STRETCH, PLANTS], three = [STRETCH, PLANTS, LUNCH];
  const moved = (time: string) => [`stretch ${time} 24`, P];
  const cases: [string, Rule[], string[] | "ask"][] = [
    // "it" is the one that was just named, never the one that is left over
    ["Water plants is fine but move it to 9 am", two, [S, "plants 09:00 6"]],
    ["Water plants is fine but move it to 9 am", [PLANTS], ["plants 09:00 6"]],
    ["Water plants is fine but move it to 9 am", three, [S, "plants 09:00 6", L]],
    ["Stretch is good but make it 5 pm", two, moved("17:00")],
    ["Leave the stretch message as it is but move it to 5 pm", two, moved("17:00")],
    ["Don't change the stretch message, just move it to 5 pm", two, moved("17:00")],
    ["Keep stretch as it is but move it to 5 pm", two, moved("17:00")],
    ["Leave the stretch days the same but move the time to 5 pm", two, moved("17:00")],
    ["Keep stretch but only on Tuesdays", two, ["stretch 16:30 2", P]],
    ["Keep stretch at 4:30 but only on Mondays", two, ["stretch 16:30 1", P]],
    ["Don't move stretch to 5 pm, move it to 6 pm", two, moved("18:00")],
    ["Don't change water plants to 9 am, change it to 10 am", two, [S, "plants 10:00 6"]],
    ["Don't delete stretch, just move it to 5 pm", two, moved("17:00")],
    ["Don't remove stretch, pause it", two, [`${S} off`, P]],
    ["Leave water plants alone. Move it to 5 pm.", two, "ask"],
    // all but one
    ["Delete all but water plants", three, [P]],
    ["Delete everything but water plants", three, [P]],
    ["Delete every reminder but lunch", three, [L]],
    ["Remove all but lunch", three, [L]],
    ["Keep only lunch, remove the rest", three, [L]],
    ["Only keep lunch", three, [L]],
    ["Keep lunch and delete the rest", three, [L]],
    ["Keep lunch, delete the others", three, [L]],
    ["Remove everything, keep lunch", three, [L]],
    ["Delete all my reminders, but I want to keep the cat one", [CAT, STRETCH, PLANTS], ["cat 07:00 1"]],
    ["Delete all reminders, I still want water plants", three, [P]],
    ["Delete all reminders except PT", [PT, PLANTS, STRETCH], ["pt 07:00 1"]],
    ["Remove all reminders but keep PT", [PT, PLANTS, STRETCH], ["pt 07:00 1"]],
    ["Delete all reminders except 💧", [DROP, PLANTS], ["drop 15:00 1"]],
    ["Remove all reminders except the morning ones", [CAT, PLANTS, STRETCH], "ask"],
    ["Remove all reminders except the last one", [CAT, PLANTS, STRETCH], "ask"],
    // the old time or days, not a rule to protect
    ["Move lunch to 1 pm, not noon", [STRETCH, LUNCH], [S, "lunch 13:00 12345"]],
    ["Move lunch to 1 pm, not 12 pm", [LUNCH], ["lunch 13:00 12345"]],
    ["Move stretch to 5 pm, not 4:30", two, moved("17:00")],
    ["Make lunch weekends, not weekdays", [STRETCH, LUNCH], [S, "lunch 12:00 06"]],
    ["Keep stretch only on Tuesdays", two, ["stretch 16:30 2", P]],
    ["Keep water plants on Sundays instead", two, [S, "plants 08:00 0"]],
    // the one ordered before the one that stays
    ["Stop water plants, stretch is good", two, [S]],
    ["Water plants on Sunday instead, stretch stays", two, [S, "plants 08:00 0"]],
    ["Stretch is good, water plants is too early, make it 9 am", two, [S, "plants 09:00 6"]],
    ["Not water plants, stretch. Move it to 5 pm.", two, moved("17:00")],
    ["Move drink water to 11 am, leave the water one alone", [DRINK, PLANTS], ["drink 11:00 12345", P]],
    ["Remove the water plants reminder but keep the plant face", two, [S]],
    // more ways to say it
    ["Move stretch to 5 pm (leave water plants alone)", two, moved("17:00")],
    ["Move stretch to 5 pm - leave water plants alone", two, moved("17:00")],
    ["Move stretch to 5 pm — don't touch water plants", two, moved("17:00")],
    ["ok leave water plants alone, move stretch to 5 pm", two, moved("17:00")],
    ["Actually leave water plants alone. Move stretch to 5 pm", two, moved("17:00")],
    ["I'd like to keep water plants but move stretch to 5 pm", two, moved("17:00")],
    ["Move stretch to 5 pm. Water plants should not move.", two, moved("17:00")],
    ["Move stretch to 5 pm. No changes to water plants.", two, moved("17:00")],
    ["Move stretch to 5 pm, leaving water plants alone", two, moved("17:00")],
    ["Move stretch to 5 pm and let water plants be", two, moved("17:00")],
  ];
  for (const [said, rules, lines] of cases)
    it(`${said} (${rules.length})`, () => {
      const r = run(said, rules);
      expect(r.lines).toEqual(lines === "ask" ? rules.map(line) : lines);
      if (lines === "ask") expect(r.plan.which).toMatch(/^Which one: /);
      // A model that would delete or move them all changes no more than the words asked for.
      const hostile = rules.flatMap(wrongModel);
      const model = run(said, rules, "claude", hostile).lines;
      for (const l of lines === "ask" ? rules.map(line) : lines) expect(model).toContain(l);
    });

  for (const said of ["Make it blue but don't change the reminders", "Don't change any reminders, just make it blue", "Don't touch my reminders, make it blue", "Keep the water reminder, make it blue"])
    it(said, () => {
      const r = run(said, two, "claude", [{ kind: "set_color", hex: "#3b82f6" }, { kind: "set_features", add: [], remove: ["reminders"] }, ...wrongModel(PLANTS)]);
      expect(r.lines).toEqual([S, P]);
      expect(r.after.shell.params.color).toBe("#3b82f6");
      expect(run(said, two).lines).toEqual([S, P]);
    });

  it("a new reminder may say keep or good", () => {
    for (const said of ["Remind me at 9 pm every day: lunch is good to prep", "Remind me at 11 am every day, keep lunch in the fridge", "Remind me at 3 pm every day: keep stretching"]) {
      const { lines } = run(said, [LUNCH, STRETCH]);
      expect(lines).toContain(L);
      expect(lines).toContain(S);
    }
    expect(run("Remind me at 9 pm every day: lunch is good to prep", [LUNCH, STRETCH]).lines).toHaveLength(3);
  });
  it("new words for a message are not another reminder", () => {
    const r = run("It should say Walk, not Stretch", [LUNCH, STRETCH]);
    expect(r.after.behavior!.rules[0].do).toEqual(LUNCH.do);
  });
  it("keeps a part whose name is in a reminder", () => expect(run("Keep the cat face", [CAT]).plan.which).toBeUndefined());
});

describe("found in the second review", () => {
  const HI: Rule = { ...at("hi", "Hi", "00:00", []), when: { kind: "startup" } };
  const OK: Rule = { ...at("ok", "OK", "00:00", []), when: { kind: "button" } };
  const TV = at("tv", "TV", "20:00", [1]);
  const CAT = at("cat", "Feed the cat", "07:00", [1]);
  const [AM, PM] = [at("am", "Take meds", "09:00", [1]), at("pm", "Take meds", "21:00", [1])];
  const two = [STRETCH, PLANTS], three = [STRETCH, PLANTS, LUNCH];
  const same = (rules: Rule[]) => rules.map(line);
  const cases: [string, Rule[], string[], "ask"?][] = [
    // a short message is no greeting
    ["Hi, remove the clock", [HI, STRETCH], same([HI, STRETCH])],
    ["ok remove the face", [OK, STRETCH], same([OK, STRETCH])],
    ["Hi, turn off the sound", [HI, STRETCH], same([HI, STRETCH])],
    ["Hi, delete all reminders", [HI, STRETCH, PLANTS], []],
    ["Hi, delete stretch", [HI, STRETCH], same([HI])],
    ["Remove the retro tv look", [TV, PLANTS], same([TV, PLANTS])],
    ["Make it a retro TV and move water plants to 9 am", [TV, PLANTS], [line(TV), "plants 09:00 6"]],
    ["Move TV to 9 pm", [TV, PLANTS], ["tv 21:00 1", P]],
    // a list after "not"
    ["Delete all reminders, not lunch or stretch", three, [S, L]],
    ["Delete all reminders but not lunch and stretch", three, [S, L]],
    ["Delete all of my reminders but not water plants or stretch", [CAT, PLANTS, STRETCH], [P, S]],
    // "all" of something else
    ["Keep lunch but remove all sounds", three, same(three)],
    ["Keep lunch, remove all beeps", three, same(three)],
    ["Keep lunch and stop all noise", three, same(three)],
    ["Keep lunch and remove everything that beeps", three, same(three)],
    ["Keep lunch, remove the rest of the parts", three, same(three)],
    // "it", and then another one
    ["Stretch is good but make it 5 pm and move lunch to 1 pm", three, same(three), "ask"],
    ["Water plants is good but make it 9 am and lunch at 1 pm", three, same(three), "ask"],
    ["Stretch is good but make it 5 pm and move water plants to 9 am", two, same(two), "ask"],
    // kept by its time
    ["Keep the 8 am one, delete the other", two, [P]],
    ["Keep the 8 am one and move the other to 5 pm", two, ["stretch 17:00 24", P]],
    ["Delete all reminders but keep the 8 am one", three, [P]],
    ["Keep the noon one and delete the others", three, [L]],
    ["Keep the 9 pm one, delete the other", [AM, PM], [line(PM)]],
    // "it" is a part
    ["Lunch is perfect, delete the clock and make it red", three, same(three)],
    ["Stretch is good. Remove the face, it is ugly", two, same(two)],
    ["Keep stretch but remove the face and make it blue", two, same(two)],
    ["Water plants is good but stop it from beeping", two, same(two)],
    ["Stretch is good. Turn off the voice, it's annoying", two, same(two)],
    ["Lunch is good but delete it", three, [S, P]],
    // not enough to go on
    ["Keep only stretch the same", two, same(two), "ask"],
    ["Only keep lunch on weekdays", three, same(three), "ask"],
    ["Remove all reminders except dinner", three, same(three), "ask"],
    ["Remove all reminders but keep dinner", three, same(three), "ask"],
    ["Turn everything off but lunch", three, [`${S} off`, `${P} off`, L]],
    ["Pause everything except water plants", three, [`${S} off`, P, `${L} off`]],
    ["Move everything to 5 pm except water plants", two, ["stretch 17:00 24", P]],
    ["Leave the stretch days alone, just change the time to 5 pm", two, ["stretch 17:00 24", P]],
    ["Stretch is good but 15 minutes earlier", two, ["stretch 16:15 24", P]],
  ];
  for (const [said, rules, lines, ask] of cases)
    it(`${said} (${rules.map((r) => r.id).join()})`, () => {
      const r = run(said, rules);
      expect(r.lines).toEqual(lines);
      if (ask) expect(r.plan.which).toMatch(/^Which one: /);
    });
  it("a new reminder without words never takes over one that stays", () => {
    for (const [said, kept] of [["Remind me at 9 pm every day, don't move water plants", P], ["Remind me at 6 pm every day and don't change water plants", P]] as const) expect(run(said, two).lines).toContain(kept);
    expect(run("Remind me at 3 pm on Fridays, lunch stays", [LUNCH, STRETCH]).lines).toEqual(expect.arrayContaining([L, S]));
  });
});

describe("found in the final review", () => {
  const two = [STRETCH, PLANTS], three = [STRETCH, PLANTS, LUNCH];
  const cases: [string, Rule[], string[]][] = [
    // the only reminder needs no name
    ["The reminder is fine but make it 5 pm", [STRETCH], ["stretch 17:00 24"]],
    ["Keep the reminder but make it 5 pm", [STRETCH], ["stretch 17:00 24"]],
    ["My reminder is fine, just make it an hour later", [LUNCH], ["lunch 13:00 12345"]],
    ["Keep the reminder but only on Mondays", [LUNCH], ["lunch 12:00 1"]],
    ["Don't remove the reminder, just pause it", [LUNCH], [`${L} off`]],
    ["Keep my reminder but change the time to 1 pm", [LUNCH], ["lunch 13:00 12345"]],
    // what is kept of the design is no reminder
    ["Remove the reminders, keep it simple", two, []],
    ["Delete all the reminders but keep the design", two, []],
    ["Delete all the reminders but keep the colour", two, []],
    ["Delete the reminders but leave the size alone", two, []],
    ["Delete the reminders but keep the budget under $40", two, []],
    // all but one, left alone or not
    ["Don't change anything except lunch, move it to 1 pm", three, [S, P, "lunch 13:00 12345"]],
    ["Leave everything alone except lunch, move that to 1 pm", three, [S, P, "lunch 13:00 12345"]],
    // everything on the robot is not every reminder
    ["Water plants is fine, turn everything blue at 5 pm", two, [S, P]],
    ["Water plants is good. Set all the lights to blue at 9 pm", two, [S, P]],
    ["Keep lunch, remove everything on the screen", three, [S, P, L]],
    ["Lunch is great. Get rid of everything on the front", three, [S, P, L]],
    ["Keep lunch and drop all but the clock", three, [S, P, L]],
    // a list with commas after "not"
    ["Delete all but not lunch, stretch", three, [S, L]],
    ["Delete all my reminders but not lunch, stretch or drink water", [...three, DRINK], [S, L, line(DRINK)]],
    ["Switch everything off but lunch", three, [`${S} off`, `${P} off`, L]],
  ];
  for (const [said, rules, lines] of cases) it(`${said} (${rules.length})`, () => expect(run(said, rules).lines).toEqual(lines));

  const on = (d: ProjectDoc, id: string) => d.features.some((f) => f.id === id && f.enabled);
  const parts: [string, Rule[], (d: ProjectDoc) => boolean][] = [
    ["Remove the face but keep the reminders", two, (d) => on(d, "face")],
    ["Remove the clock but keep my reminders", two, (d) => on(d, "clock")],
    ["Lunch is fine, remove the clock", [LUNCH], (d) => on(d, "clock")],
    ["Keep lunch but remove the face", [LUNCH], (d) => on(d, "face")],
    ["Leave my reminders alone and switch to the pod body", two, (d) => d.shell.styleId === "retro-tv"],
  ];
  for (const [said, rules, has] of parts)
    it(`${said}: the part goes, the reminders stay`, () => {
      const { after, lines } = run(said, rules);
      expect(has(after)).toBe(false);
      expect(lines).toEqual(rules.map(line));
    });
});

describe("only told what to leave alone", () => {
  for (const said of ["Leave water plants alone", "Don't move water plants to 5 pm", "Don't change the water plants reminder.", "Keep water plants as it is", "Don't remove stretch or water plants"])
    it(said, () => {
      for (const r of [run(said, [STRETCH, PLANTS]), run(said, [STRETCH, PLANTS], "claude", wrongModel(PLANTS))]) {
        expect(r.lines).toEqual([S, P]);
        expect(r.plan.which).toMatch(/Water plants” stays at 8 AM/);
      }
    });
});

describe("when it is not clear which one is meant", () => {
  for (const [said, rules] of [
    ["Move the reminder to 5 pm. Leave lunch alone.", [STRETCH, PLANTS, LUNCH]],
    ["Move stretch and water plants to 5 pm", [STRETCH, PLANTS]],
    ["Move water plants to 5 pm but leave water plants alone", [STRETCH, PLANTS]],
    ["Remove stretch, and I like water plants", [STRETCH, PLANTS]],
    ["Move the water one to 5 pm", [DRINK, PLANTS]],
  ] as [string, Rule[]][])
    it(said, () => {
      const r = run(said, rules);
      expect(r.plan.which).toMatch(/^Which one: /);
      expect(r.lines).toEqual(rules.map(line));
    });
});

describe("what is not about a reminder stays as it was read", () => {
  it("changes the body and keeps the reminder", () => {
    const r = run("Make it wider and leave water plants alone", [STRETCH, PLANTS]);
    expect(r.after.shell.params.width).toBeGreaterThan(base.shell.params.width);
    expect(r.lines).toEqual([S, P]);
  });
  it("adds one beside the one that is kept", () => {
    const r = run("Leave water plants alone and remind me to eat lunch at noon every day", [PLANTS]);
    expect(r.lines[0]).toBe(P);
    expect(r.lines).toHaveLength(2);
    expect(r.lines[1]).toMatch(/12:00 0123456$/);
    const again = run("Don't change water plants. Remind me to eat lunch at noon every day", [PLANTS]);
    expect(again.lines[0]).toBe(P);
    expect(again.lines).toHaveLength(2);
  });
  it("does not take the words of a message for an order", () => {
    const r = run('Change the message to "Leave lunch alone"', [LUNCH]);
    expect(r.after.behavior!.rules[0].do).toEqual([{ kind: "message", text: "Leave lunch alone" }]);
    expect(r.lines).toEqual([L]);
  });
  it("moves a reminder and adds the nod in one go", () => {
    const r = run("Add nodding and move stretch to 5 pm. Leave water plants alone.", [STRETCH, PLANTS]);
    expect(r.lines).toEqual(["stretch 17:00 24", P]);
    expect(r.after.behavior!.rules[1].do).toEqual(PLANTS.do);
  });
  it("says what stayed", () => expect(run("Move stretch to 5 pm. Leave water plants alone.", [STRETCH, PLANTS]).plan.notes?.join(" ")).toMatch(/“Water plants” stays at 8 AM, on Saturday/));
});
