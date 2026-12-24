/** Writes firmware/poiara/zones.h from the app's time zones. Usage: npx tsx scripts/build-zones.ts */
import { writeFileSync } from "node:fs";
import { zonesHeader } from "../src/firmware/zones";

writeFileSync("firmware/poiara/zones.h", zonesHeader());
