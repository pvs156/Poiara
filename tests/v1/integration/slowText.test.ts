/** A message of blank space must not keep the server, or the page, busy: these functions run on whatever anyone sends. */
import { describe, expect, it } from "vitest";
import { mapPromptRules } from "@/ai/mapPrompt";
import { chatRules } from "@/chat/rules";
import { clarify } from "@/intake/clarify";
import { readIntent } from "@/intake/intent";
import { readMessage } from "@/intake/message";
import { readSentence } from "@/landing/reader";
import { designWith, olderWith } from "../_kit/docs";

const LONG = 2000;
const fill = (unit: string) => `a${unit.repeat(Math.floor((LONG - 2) / unit.length))}b`;
const TEXTS = { spaces: fill(" "), tabs: fill("\t"), "empty lines": fill("\n"), "lines of blanks": fill("\n \n"), "hard spaces": fill("\u00a0"), "one word": fill("a"), "a comma each": fill(" ,"), nots: fill(" not"), ands: fill(" and"), times: fill(" at 3 pm"), reminders: fill(" remind me and") };
const empty = { ...olderWith(["clock"]), parts: [], features: [] };
const clock = designWith(["clock", "face"]);
const READERS = {
  mapPromptRules: (t: string) => mapPromptRules(t),
  readIntent: (t: string) => readIntent(t, mapPromptRules("")),
  readMessage: (t: string) => readMessage(t),
  clarify: (t: string) => clarify(t),
  "chat, no robot yet": (t: string) => chatRules(t, empty as never),
  "chat about a robot": (t: string) => chatRules(t, clock),
  "the homepage's box": (t: string) => readSentence(t.slice(0, 200)), // as long as the box allows
};
describe.each(Object.entries(READERS))("%s", (_n, run) => {
  it.each(Object.entries(TEXTS))("reads 2,000 characters of %s quickly", (_t, text) => {
    const from = performance.now();
    run(text);
    expect(performance.now() - from).toBeLessThan(500);
  });
});
