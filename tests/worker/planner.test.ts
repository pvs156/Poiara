import { expect, it } from "vitest";
import { plannerFor } from "../../worker/src/planner";

it("needs a key and a model; without any key the rules answer", () => {
  expect(plannerFor({})).toBeNull();
  expect(plannerFor({ OPENROUTER_API_KEY: "k" })).toBeNull();
  expect(plannerFor({ OPENROUTER_API_KEY: "k", AI_MODEL: "a/b" })).not.toBeNull();
  expect(plannerFor({ ANTHROPIC_API_KEY: "k" })).not.toBeNull();
});
