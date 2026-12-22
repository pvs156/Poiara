/** Named zones for the picker, and names for the rule strings a robot reports. */
import { describe, it, expect } from "vitest";
import { tzText, zoneFor, zoneNames } from "@/devices/timezone";
import { posixTz } from "@/firmware/settings";
import { LONDON, NYC } from "./fixtures";

describe("time zones", () => {
  it("offers named zones, each of which gives the robot a rule", () => {
    const names = zoneNames();
    expect(names.length).toBeGreaterThan(100);
    for (const n of ["America/New_York", "Europe/London", "UTC"]) expect(names).toContain(n);
    expect(new Set(names).size).toBe(names.length);
  });
  it("names a rule by the zone that was picked when it still matches, else by one with the same rule", () => {
    const paris = posixTz("Europe/Paris");
    expect(zoneFor(paris, "Europe/Paris")).toBe("Europe/Paris");
    expect(posixTz(zoneFor(paris) ?? "")).toBe(paris);
    expect(zoneFor(NYC, "Europe/Paris")).not.toBe("Europe/Paris");
    expect(zoneFor("XYZ-3:17")).toBeNull();
  });
  it("shows the zone's name, or the rule itself when no zone has it", () => {
    expect(tzText(LONDON, "Europe/London")).toBe("Europe/London");
    expect(tzText("XYZ-3:17")).toBe("XYZ-3:17");
  });
});
