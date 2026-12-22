/** "Every hour from 00:00 to 00:00" runs once a day: the design says so, and says how to get the whole day. */
import { it, expect } from "vitest";
import { ruleMoments } from "@/behavior/schedule";
import { validateBehavior } from "@/behavior/validate";
import type { When } from "@/model/v1/behavior";
import { designWith } from "../../_kit/docs";

const every = (from: string, to: string): When => ({ kind: "every", everyMin: 60, from, to, days: [0, 1, 2, 3, 4, 5, 6] });
const issues = (when: When, on = true) => validateBehavior({ ...designWith(["clock"], "pod"), behavior: { rules: [{ id: "r1", on, when, do: [{ kind: "message", text: "Hello" }] }] } });

it.each([["00:00", "23:59"], ["09:00", "08:59"]])("from %s to the same time is a warning, and the end it names gives the whole day", (from, end) => {
  expect(ruleMoments(every(from, from)).size).toBe(7);
  expect(issues(every(from, from))).toEqual([{ ruleId: "r1", severity: "warning", message: `Starts and ends at ${from}, so it runs once a day. For the whole day, end at ${end}.` }]);
  expect(ruleMoments(every(from, end)).size).toBe(7 * 24);
  expect(issues(every(from, end))).toEqual([]);
});
it("a rule that is off, or that runs at one time by choice, has no warning", () => {
  expect(issues(every("09:00", "09:00"), false)).toEqual([]);
  expect(issues({ kind: "at", time: "09:00", days: [1] })).toEqual([]);
});
