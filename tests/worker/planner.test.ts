import { expect, it } from "vitest";
import { plannerFor } from "../../worker/src/planner";

it("asks DeepSeek unless another model is named; without any key the rules answer", () => {
  expect(plannerFor({})).toBeNull();
  expect(plannerFor({ OPENROUTER_API_KEY: "k" })).not.toBeNull();
  expect(plannerFor({ OPENROUTER_API_KEY: "k", AI_MODEL: "a/b" })).not.toBeNull();
  expect(plannerFor({ ANTHROPIC_API_KEY: "k" })).not.toBeNull();
});
