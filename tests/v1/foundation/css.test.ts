/** One stylesheet per stream, loaded once after globals.css, and every selector in it starts with the stream's prefix. */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { STREAM_IDS, type StreamId } from "@/model/v1/streams";

export const CSS_PREFIXES: Record<StreamId, string[]> = {
  a: [".lib-"],
  b: [".hist-"],
  c: [".intake-"],
  d1: [".inv-", ".cost-"],
  d2: [".src-", ".sub-"],
  e: [".print-"],
  f: [".check-"],
  g: [".beh-", ".sim-"],
  h: [".gd-"],
  i: [".robot-", ".fw-"],
};
/** Stream H may also style these existing guide classes, but only inside @media (max-width: 639px). */
const H_NARROW_ONLY = [".guide", ".guide-stage", ".guide-panel", ".panel-nav"];

type Rule = { selector: string; media: string[] };

/** The style rules of a stylesheet, each with the @media conditions around it. Throws on an at-rule a stream may not use. */
export function rulesOf(css: string): { rules: Rule[]; keyframes: string[] } {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: Rule[] = [];
  const keyframes: string[] = [];
  const walk = (body: string, media: string[]) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf("{", i);
      if (open < 0) {
        if (body.slice(i).trim()) throw new Error(`Stray text outside a rule: "${body.slice(i).trim().slice(0, 60)}"`);
        return;
      }
      let depth = 1;
      let close = open + 1;
      for (; close < body.length && depth > 0; close++) depth += body[close] === "{" ? 1 : body[close] === "}" ? -1 : 0;
      if (depth) throw new Error("Unbalanced braces");
      const head = body.slice(i, open).trim();
      const inner = body.slice(open + 1, close - 1);
      if (head.startsWith("@media") || head.startsWith("@supports") || head.startsWith("@container")) walk(inner, [...media, head]);
      else if (head.startsWith("@keyframes")) keyframes.push(head.replace("@keyframes", "").trim());
      else if (head.startsWith("@")) throw new Error(`"${head.split(/\s/)[0]}" is not allowed in a stream stylesheet`);
      else for (const selector of head.split(",")) rules.push({ selector: selector.trim(), media });
      i = close;
    }
  };
  walk(text, []);
  return { rules, keyframes };
}

/** Why a stream's stylesheet breaks the rules, one line per problem. */
export function cssProblems(stream: StreamId, css: string): string[] {
  const prefixes = CSS_PREFIXES[stream];
  const out: string[] = [];
  let parsed: ReturnType<typeof rulesOf>;
  try {
    parsed = rulesOf(css);
  } catch (err) {
    return [err instanceof Error ? err.message : String(err)];
  }
  const { rules, keyframes } = parsed;
  for (const { selector, media } of rules) {
    if (prefixes.some((p) => selector.startsWith(p))) continue;
    const narrow = media.some((m) => /^@media\s*\(\s*max-width:\s*639px\s*\)$/.test(m));
    if (stream === "h" && narrow && H_NARROW_ONLY.some((c) => selector === c || new RegExp(`^${c.replace(/[.-]/g, "\\$&")}(?![\\w-])`).test(selector))) continue;
    out.push(`"${selector}" must start with ${prefixes.join(" or ")}`);
  }
  for (const name of keyframes) if (!prefixes.some((p) => name.startsWith(p.slice(1)))) out.push(`@keyframes ${name} must start with ${prefixes.map((p) => p.slice(1)).join(" or ")}`);
  return out;
}

describe("the stylesheet checker", () => {
  it("accepts prefixed selectors, in and out of media queries, and prefixed keyframes", () => {
    expect(cssProblems("d1", ".inv-row { color: var(--ink); }\n.cost-total, .inv-row:hover > .x { margin: 0; }\n@media (max-width: 639px) { .cost-panel { display: block; } }\n@keyframes inv-fade { from { opacity: 0; } to { opacity: 1; } }")).toEqual([]);
    expect(cssProblems("a", "/* .topbar { } */")).toEqual([]);
  });
  it("refuses another stream's prefix, a bare element, a shared class, and a prefix that is not first", () => {
    expect(cssProblems("a", ".hist-row { }")).toHaveLength(1);
    expect(cssProblems("a", "button { }")).toHaveLength(1);
    expect(cssProblems("a", ".topbar .lib-card { }")).toHaveLength(1);
    expect(cssProblems("a", ".lib-card, .sheet { }")).toEqual(['".sheet" must start with .lib-']);
    expect(cssProblems("a", "@media (max-width: 639px) { .guide { } }")).toHaveLength(1);
    expect(cssProblems("a", "@keyframes spin { }")).toHaveLength(1);
    expect(cssProblems("a", '@import "x.css";')).not.toEqual([]);
  });
  it("lets stream H restyle the guide's own classes, only below 640 px", () => {
    const narrow = "@media (max-width: 639px) { .guide { display: block; } .guide .rail { display: none; } .guide-stage, .guide-panel { height: auto; } .panel-nav { position: static; } .gd-select { width: 100%; } }";
    expect(cssProblems("h", narrow)).toEqual([]);
    expect(cssProblems("h", ".guide { display: block; }")).toHaveLength(1);
    expect(cssProblems("h", "@media (max-width: 1099px) { .guide { display: block; } }")).toHaveLength(1);
    expect(cssProblems("h", "@media (max-width: 639px) { .guidebook { } .topbar { } }")).toHaveLength(2);
  });
});

describe("the stream stylesheets", () => {
  it.each(STREAM_IDS)("src/app/v1/%s.css exists and keeps to its prefix", (id) => {
    const file = `src/app/v1/${id}.css`;
    expect(existsSync(file), file).toBe(true);
    expect(cssProblems(id, readFileSync(file, "utf8"))).toEqual([]);
  });
  it("styles.ts imports the ten files, in stream order, and nothing else", () => {
    const imports = [...readFileSync("src/app/v1/styles.ts", "utf8").matchAll(/^import\s+"([^"]+)";$/gm)].map((m) => m[1]);
    expect(imports).toEqual(STREAM_IDS.map((id) => `./${id}.css`));
  });
  it("the layout loads them once, after globals.css", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    const globals = layout.indexOf('import "./globals.css";');
    const streams = layout.indexOf('import "./v1/styles";');
    expect(globals).toBeGreaterThan(-1);
    expect(streams).toBeGreaterThan(globals);
    expect(layout.match(/v1\/styles/g)).toHaveLength(1);
  });
});
