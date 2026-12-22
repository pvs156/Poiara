/** sim/expected-log.txt in the build pack: what the bot should do when someone runs the same script on it. Pure. */
import { clockAt } from "./engine";
import { eventsOf, formatTrace } from "./trace";
import type { Timeline } from "./types";

/** The fixed labels. The tab and the pack say the same words. */
export const LABEL = {
  simulation: "Simulation, not a test of your bot",
  reply: "Simulated online reply",
  hardware: "Untested on hardware",
} as const;

export function expectedLog(t: Timeline, designName: string): string {
  const title = `${designName}: expected log`;
  const lines = t.entries.map((e) => `${clockAt(t, e.ms).stamp}  ${e.text}${e.simulatedReply ? ` (${LABEL.reply})` : ""}`);
  return `${title}
${"=".repeat(title.length)}

${LABEL.simulation}.
${LABEL.hardware}: sound, motion and speech.

This is what the bot should do when the script in script.json runs. Times are on the bot's own clock.

${lines.join("\n")}

What the bot sends over USB meanwhile
-------------------------------------
Compare these lines with your bot's log, or let the Simulate tab do it: "Compare with my bot".

${eventsOf(t).map((e) => formatTrace(e.event)).join("\n")}
`;
}
