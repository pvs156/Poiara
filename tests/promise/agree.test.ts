/** Short answers to something Claude offered, and Claude acting without being asked. */
import { describe, expect, it, vi } from "vitest";
import { exclusionsOf } from "@/model/v1/brief";
import { json, load } from "../v1/c/_load";

vi.mock("@/stores/checkpoint", () => ({ checkpoint: () => "v1", restoreVersion: () => false }));
const STRETCH = "A silent TV that reminds me to stretch at 3 pm on weekdays";
const move = (id: string) => ({ kind: "set_rule", id, on: true, when: { kind: "at", time: "16:00", days: [1] }, do: [{ kind: "message", text: "Stretch" }] });
/** The usual TV, then a Claude that answers with these edits whatever is said. */
async function after(edits: (id: string) => unknown[], reply = "Done.") {
  let id = "";
  const t = await load((url) => {
    if (url === "/api/map" || !id) throw new Error("offline");
    return json({ source: "claude", reply, edits: edits(id) });
  });
  await t.send(STRETCH);
  id = t.s().project.behavior!.rules[0].id;
  return t;
}
const time = (t: Awaited<ReturnType<typeof after>>) => (t.s().project.behavior!.rules[0].when as { time: string }).time;

describe("what a planner may do", () => {
  it.each(["yes", "Yes please", "ok, do it", "sure, go ahead"])("%s carries out what it offered", async (say) => {
    const t = await after((id) => [move(id)]);
    await t.send(say);
    expect(time(t)).toBe("16:00");
  });
  it("a question changes nothing, whatever it proposes", async () => {
    const t = await after((id) => [move(id), { kind: "set_exclusions", add: [], remove: ["sound"] }, { kind: "set_features", add: ["speech"], remove: [] }]);
    await t.send("why is there no sound?");
    expect(time(t)).toBe("15:00");
    expect(exclusionsOf(t.s().project)).toEqual(["sound"]);
  });
  it("a message about the colour moves no reminder", async () => {
    const t = await after((id) => [move(id), { kind: "set_color", color: "#0000ff" }]);
    await t.send("make it blue");
    expect(time(t)).toBe("15:00");
  });
  it("the amount the person typed is the budget", async () => {
    const t = await after(() => [{ kind: "set_budget", usd: 500 }]);
    await t.send("my budget is $45");
    expect(t.s().project.intake?.budgetUsd).toBe(45);
  });
  it("a claim over an empty design is not shown, and the words are read instead", async () => {
    const t = await load((url) => (url === "/api/map" ? Promise.reject(new Error("offline")) : json({ source: "claude", reply: "Here is your silent clock, ready to build!", edits: [] })));
    await t.send("A silent clock");
    expect(t.on()).toEqual(["clock"]);
    expect(t.last().text).not.toMatch(/ready to build/);
  });
  it("a claim when nothing changed is not shown", async () => {
    const t = await after(() => [], "Your bot has an animated face and I gave it a buzzer.");
    await t.send("give it more personality");
    expect(t.last().text).toMatch(/^Nothing in your design changed\. I could /);
    expect(t.last().text).not.toMatch(/buzzer|Your bot has/);
  });
});
