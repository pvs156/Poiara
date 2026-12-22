/** What a clause asks for beside a feature it names is listed as left out, also inside "with …". */
import { it, expect } from "vitest";
import { mapPromptRules } from "@/ai/mapPrompt";
import { readIntent } from "@/intake/intent";

it.each([
  ["a bluetooth speaker", ["speech"], ["bluetooth"]],
  ["a clock with bluetooth speaker", ["clock", "speech"], ["bluetooth"]],
  ["a clock with a camera button", ["clock", "dismiss-button"], ["camera"]],
])("%s", (s, features, unsupported) => {
  expect(readIntent(s, mapPromptRules(s))).toMatchObject({ features, unsupported });
});
