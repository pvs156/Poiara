/** Which of a step's needs are tools: things you use and keep, not parts that stay in the bot. Pure. */
import type { GuideStep } from "@/guide/steps";

const TOOLS = [/\bscrewdriver\b/i, /\b(cutters|pliers|wire stripper)\b/i, /\bsandpaper\b/i, /\bfoam tape\b/i, /\b(hot glue|tape)\b/i, /\bUSB-C\b.*\bcable\b/i, /\bChrome or Edge\b/i, /\bphone\b/i, /\bruler\b/i, /\b3D printer\b/i, /\bpen and paper\b/i];
/** "2× Amplifier …" is a line of the parts list, whatever its name says. */
const isTool = (need: string) => !/^\d+× /.test(need) && TOOLS.some((t) => t.test(need));

export const toolsFor = (step: GuideStep): string[] => step.needs.filter(isTool);
export const otherNeeds = (step: GuideStep): string[] => step.needs.filter((n) => !isTool(n));
