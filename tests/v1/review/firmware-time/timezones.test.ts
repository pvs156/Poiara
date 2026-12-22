/**
 * The bot's time zone rules against a release of the tz database (tzdb.json), not against Node's own copy, which can be
 * older than the latest change of law. tzdb.json holds the rule each zone file of that release ends with: the last line
 * of the compiled file, e.g. `tail -1 /usr/share/zoneinfo/America/Vancouver`. To take in a newer release, write the file
 * again from it, and check that no zone has a change still to come that its last line leaves out.
 */
import { describe, it, expect } from "vitest";
import { decodeSettings, encodeSettings, posixTz, settingsFor, TIME_ZONES } from "@/firmware/settings";
import { pendingFor } from "@/devices/pending";
import { designWith } from "../../_kit/docs";
import { MAC_A, POD, robot, settingsOf } from "../../i/fixtures";
import tzdb from "./tzdb.json";

/** The same rule written the other way round: the database has Irish summer time as the exception, the table has winter. */
const SAME: Record<string, string> = { "GMT0IST,M3.5.0/1,M10.5.0": "IST-1GMT0,M10.5.0,M3.5.0/1" };

describe("the time zones the bot knows", () => {
  it.each(Object.entries(tzdb.rules))(`%s keeps the rule of tz ${tzdb.release}`, (zone, rule) => {
    expect(posixTz(zone)).toBe(SAME[rule] ?? rule);
  });
  it("every zone in the picker is compared", () => {
    expect(TIME_ZONES.filter((z) => !(z in tzdb.rules))).toEqual([]);
  });
  it.each([["America/Vancouver", "MST7"], ["America/Edmonton", "CST6"], ["America/Winnipeg", "EST5"]])("a design set to %s puts the bot on the same time all year", (timeZone, rule) => {
    const doc = { ...designWith(["clock"], "pod"), behavior: { timeZone, rules: [] } };
    expect(decodeSettings(encodeSettings(settingsFor(doc, { timeZone: "UTC" })))?.tz).toBe(rule);
  });
  it("a robot installed with the old rule has a time zone change waiting", () => {
    const old = robot(MAC_A, POD);
    const r = { ...old, zone: "America/Vancouver", installed: { ...old.installed!, settings: settingsOf(POD, "Clocky", "PST8PDT,M3.2.0,M11.1.0") } };
    expect(pendingFor(POD, r, { name: "Clocky", timeZone: "America/Vancouver" })).toMatchObject([{ field: "tz", to: "America/Vancouver", kind: "settings" }]);
  });
});
