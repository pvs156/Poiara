/** The parts list speaks only of parts that are on it. */
import { expect, it } from "vitest";
import { bomRows, selectParts as todays } from "@/derive/selectParts";

const screws = (features: Parameters<typeof todays>[0], older = true) => {
  const parts = todays(features, "rounded-cube", { older });
  return [parts.find((p) => p.partId === "screws-m2x8")!.role, bomRows(parts, "US").find((r) => r.partId === "screws-m2x8")!.role];
};
it("screws hold a servo only when there is one", () => {
  expect(screws(["clock"])).toEqual(["Holds the back plate in place", "Holds the back plate in place"]);
  expect(screws(["face", "nod"])).toEqual(["Holds the back plate and the servo in place", "Holds the back plate and the servo in place"]);
  expect(screws(["face", "nod"], false).join()).not.toMatch(/servo/);
});
