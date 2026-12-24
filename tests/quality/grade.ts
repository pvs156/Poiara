/** Did the person get the robot they meant? Checks one answered case against what was wanted. See run.ts. Pure. */
import type { Action, Rule } from "@/model/v1/behavior";

/** A rule wanted: its time ("15:00", or "60m 09:00-17:00"), its days (null: any) and what its message is about. */
type WantedRule = [time: string, days: number[] | null, message: string];
export type Want = Partial<{
  on: string[]; off: string[]; exclude: string[]; excludeHas: string[]; rules: WantedRule[]; rulesHas: WantedRule[]; rulesAny: string[]; rulesTime: string;
  notDaily: boolean; ruleNod: boolean; keepRules: boolean; quiet: [string, string];
  body: string; bodyNot: string; color: keyof typeof COLOURS; notColor: keyof typeof COLOURS; width: number; maxMm: number; orMention: string; maxHeight: number; taller: boolean; smaller: boolean; fits: boolean;
  printer: string | null; access: string; budget: number; budgetSet: boolean; name: string; named: boolean;
  start: boolean; nobot: boolean; same: boolean; keep: boolean; mention: string[]; never: string[]; zone: boolean;
}>;
export type Case = { id: string; group: string; setup: string[]; say: string; want: Want };
/** The design at one moment, as far as the checks look at it. */
export type Shot = {
  name: string | null; prompt: string; on: string[]; exclude: string[]; blocked: string[]; rules: Rule[]; quiet?: { from: string; to: string }; tz?: string; unsupported: string[];
  body: string; size: Record<string, number> & { color: never }; printer: string | null; printerName?: string; intake?: Record<string, unknown>; parts: number; unfit: number;
};
export type Shown = { role: string; text: string; refused?: string[]; notes?: string[]; actions?: string[]; card?: { why: string; stage: string } };
export type Call = { kind: "chat" | "map"; ms: number; body: { source?: string } & Record<string, unknown> };
export type Result = { id: string; group: string; say: string; before: Shot; after: Shot; shown: Shown[]; calls: Call[]; error?: string };

const hsl = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [M, m] = [Math.max(r, g, b), Math.min(r, g, b)];
  const d = M - m;
  return { h: d ? (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 : 0, s: M ? d / M : 0, l: (M + m) / 2 };
};
type Hsl = ReturnType<typeof hsl>;
const COLOURS = {
  red: (c: Hsl) => (c.h < 18 || c.h > 345) && c.s > 0.5,
  yellow: (c: Hsl) => c.h > 38 && c.h < 66 && c.s > 0.3,
  green: (c: Hsl) => c.h > 75 && c.h < 185 && c.s > 0.1,
  blue: (c: Hsl) => c.h > 195 && c.h < 255 && c.s > 0.3,
  purple: (c: Hsl) => c.h > 255 && c.h < 320 && c.s > 0.2,
  pink: (c: Hsl) => (c.h > 300 || c.h < 15) && c.s > 0.15 && c.l > 0.55,
  black: (c: Hsl) => c.l < 0.3,
  white: (c: Hsl) => c.l > 0.85,
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const re = (s: string) => new RegExp(s, "i");
export const whenOf = (r: Rule): string => (r.when.kind === "at" ? r.when.time : r.when.kind === "every" ? `${r.when.everyMin}m ${r.when.from}-${r.when.to}` : r.when.kind);
export const messageOf = (r: Rule): string => r.do.flatMap((a: Action) => (a.kind === "message" ? [a.text] : [])).join("|");
const daysOf = (r: Rule): number[] => ("days" in r.when ? [...r.when.days].sort() : []);
/** Everything the person reads. */
export const textOf = (r: Pick<Result, "shown">): string => r.shown.map((s) => [s.text, ...(s.refused ?? []), ...(s.notes ?? [])].join(" ")).join("\n");

/** What is wrong, or nothing. */
export function grade(r: Result, w: Want): string[] {
  const bad: string[] = [];
  const no = (wrong: unknown, why: string) => void (wrong && bad.push(why));
  const { after: a, before: b } = r;
  const text = textOf(r);
  no(r.error, String(r.error));
  for (const x of w.on ?? []) no(!a.on.includes(x), `missing ${x}`);
  for (const x of w.off ?? []) no(a.on.includes(x), `has ${x}`);
  const hit = ([t, d, p]: WantedRule, exact: boolean) => a.rules.some((x) => x.on && (exact ? whenOf(x) === t : whenOf(x).startsWith(t)) && (!d || same(daysOf(x), d)) && re(p).test(messageOf(x)));
  if (w.rules) {
    for (const x of w.rules) no(!hit(x, true), `rule ${x[0]}`);
    no(a.rules.length > w.rules.length, "extra rules");
  }
  for (const x of w.rulesHas ?? []) no(!hit(x, false), `rule ${x[0]}`);
  no(w.rulesAny && !a.rules.some((x) => w.rulesAny!.includes(whenOf(x))), "rule time");
  no(w.rulesTime && !a.rules.some((x) => whenOf(x) === w.rulesTime), "rule time");
  no(w.notDaily && a.rules.some((x) => x.on && daysOf(x).length === 7), "runs every day");
  no(w.access && a.intake?.printerAccess !== w.access, `printer access ${a.intake?.printerAccess}`);
  no(w.ruleNod && !a.rules.every((x) => x.do.some((d) => d.kind === "nod")), "reminder does not nod");
  no(w.keepRules && !same(a.rules, b.rules), "rules changed");
  no(w.quiet && !same([a.quiet?.from, a.quiet?.to], w.quiet), `quiet hours ${a.quiet?.from}-${a.quiet?.to}`);
  const all = (x: string[]) => [...new Set(x.includes("sound") ? [...x, "buzzer"] : x)].sort();
  no(w.exclude && !same(all(a.exclude), all(w.exclude)), `exclusions ${a.exclude}`);
  for (const x of w.excludeHas ?? []) no(!a.exclude.includes(x), `not ruled out ${x}`);
  no(w.body && a.body !== w.body, `body ${a.body}`);
  no(w.bodyNot && a.body === w.bodyNot, "body same");
  no("printer" in w && a.printer !== w.printer, `printer ${a.printer}`);
  no(w.budget && a.intake?.budgetUsd !== w.budget, `budget ${a.intake?.budgetUsd}`);
  no(w.budgetSet && typeof a.intake?.budgetUsd !== "number", "budget unset");
  const colour = hsl(String(a.size.color));
  no(w.color && !COLOURS[w.color](colour), `colour ${a.size.color}`);
  no(w.notColor && COLOURS[w.notColor](colour), `colour ${a.size.color}`);
  no(w.name && !re(w.name).test(a.name ?? ""), `name ${a.name}`);
  no(w.named && !a.name, "no name");
  no(w.maxMm && Math.max(a.size.width, a.size.depth) > w.maxMm && !re(w.orMention ?? "$^").test(text), "size ignored");
  no(w.width && a.size.width !== w.width, `width ${a.size.width}`);
  no(w.taller && !(a.size.height > b.size.height), "not taller");
  no(w.smaller && !(a.size.width < b.size.width || a.size.height < b.size.height), "not smaller");
  no(w.maxHeight && a.size.height > w.maxHeight, `height ${b.size.height} to ${a.size.height}`);
  no(w.fits && a.unfit, "does not fit its parts");
  no(w.start && !a.parts && !r.shown.some((s) => s.card), "no bot, no choices");
  no(w.nobot && a.parts, "built a bot");
  no(w.same && !same({ ...a, name: 0, prompt: 0 }, { ...b, name: 0, prompt: 0 }), "design changed");
  no(w.keep && !same(a.on, b.on), "features changed");
  for (const x of w.mention ?? []) no(!re(x).test(text), `not said: ${x}`);
  for (const x of w.never ?? []) no(re(x).test(text), `said: ${x}`);
  return bad;
}

/** One case for a person to read: what was said, the design, the reply and the model's own answer. */
export function listing(r: Result, c: Case, bad: string[]): string {
  const { after: a } = r;
  const rules = a.rules.map((x) => `${x.on ? "" : "(off) "}${whenOf(x)} d${daysOf(x)} "${messageOf(x)}" ${x.do.map((d) => d.kind)}`).join(" ; ");
  return [
    `${bad.length ? "FAIL" : "ok  "} [${r.id}] ${c.setup.length ? `(${c.setup.join(" > ")}) ` : ""}${r.say}`,
    ...(bad.length ? [`   !! ${bad.join("; ")}`] : []),
    `   = ${a.parts ? a.on.join(",") : "NO BOT"} | ${a.body} ${a.size.color} ${[a.size.width, a.size.depth, a.size.height].map(Math.round).join("x")}${a.unfit ? " DOES NOT FIT" : ""} | no: ${a.exclude} | ${rules}${a.quiet ? ` | quiet ${a.quiet.from}-${a.quiet.to}` : ""} | name=${a.name} printer=${a.printer ?? a.printerName ?? ""} $${a.intake?.budgetUsd ?? ""}`,
    ...r.shown.map((s) => `   ${s.role === "system" ? "~" : ">"} ${s.text}${s.refused ? ` [refused: ${s.refused.join(" ")}]` : ""}${s.notes ? ` [notes: ${s.notes.join("; ")}]` : ""}${s.card ? ` [card ${s.card.why}]` : ""}${s.actions ? ` {${s.actions}}` : ""}`),
    ...r.calls.map((x) => `   ${x.kind} ${x.body.source} ${x.ms}ms raw: ${JSON.stringify(x.body)}`),
  ].join("\n");
}
