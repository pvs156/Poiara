/**
 * The places the bot's own page offers for its time zone: the same list and the same rules as the app's own picker
 * (TIME_ZONES and posixTz in settings.ts), written out as firmware/poiara/zones.h by scripts/build-zones.ts. Pure.
 */
import { posixTz, TIME_ZONES } from "./settings";

export type ZoneRow = { region: string; city: string; rule: string };

/** By region, then by city, as they are listed. "America/Argentina/Buenos_Aires" is Buenos Aires, in America. */
export function zoneRows(): ZoneRow[] {
  const rows = TIME_ZONES.map((iana) => {
    const parts = iana.replaceAll("_", " ").split("/");
    return { region: parts.length > 1 ? parts[0] : "Other", city: parts[parts.length - 1], rule: posixTz(iana) };
  });
  const place = (r: ZoneRow) => `${r.region === "Other" ? "~" : r.region}/${r.city}`;
  return rows.sort((a, b) => (place(a) < place(b) ? -1 : 1));
}

export function zonesHeader(): string {
  const rows = zoneRows().map((r) => `  {${[r.region, r.city, r.rule].map((s) => JSON.stringify(s)).join(", ")}},`);
  return `#pragma once
// Written by scripts/build-zones.ts from src/firmware/settings.ts: change the list there, not here.
// Places and their time zone rules (POSIX TZ), for the bot's own page (mod_web.h).

struct Zone {
  const char *region, *city, *rule;
};
static const Zone ZONES[] = {
${rows.join("\n")}
};
static const int ZONE_COUNT = sizeof(ZONES) / sizeof(ZONES[0]);
`;
}
