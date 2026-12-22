/** The release test's fixed briefs: what each one must and must not become. Add to them; don't soften them. */
import type { ExclusionId } from "@/model/v1/brief";
import type { FeatureId } from "@/model/ids";

const ALL = [0, 1, 2, 3, 4, 5, 6];
const WORK = [1, 2, 3, 4, 5];
export type Want = {
  exclude?: ExclusionId[];
  /** [time, or minutes and window; days; message]. Drafts carry a "?" as the fourth. */
  rules?: [string, number[], string, "?"?][];
  on?: FeatureId[];
  off?: FeatureId[];
  body?: string;
  printer?: string | null;
  budget?: number;
  /** Asked for and ruled out: an open question. */
  blocked?: FeatureId[];
  /** Words the last reply must hold. */
  says?: RegExp[];
  /** Words it must not. */
  never?: RegExp;
};
export type Brief = { id: string; turns: [string, Want][] };

export const REFERENCE = "Make a silent retro TV that reminds me to stretch at 3 pm on weekdays. No buzzer, no voice, no motion. I have a Bambu A1 mini and a $45 budget.";
const SILENT: FeatureId[] = ["alarm-sound", "speech", "voice"];

export const BRIEFS: Brief[] = [
  { id: "reference", turns: [
    [REFERENCE, { exclude: ["sound", "buzzer", "voice", "motion"], rules: [["15:00", WORK, "Stretch"]], on: ["clock"], off: [...SILENT, "nod", "reminders", "dismiss-button"], body: "retro-tv", printer: "bambu-a1-mini", budget: 45, says: [/“Stretch”/, /silently/, /3 PM/, /Monday to Friday/, /Retro TV/, /won't need a buzzer/, /A1 mini/, /can't confirm the full budget/] }],
    ["Move it to 4 pm", { exclude: ["sound", "buzzer", "voice", "motion"], rules: [["16:00", WORK, "Stretch"]], off: [...SILENT, "nod"], says: [/4 PM/, /was at 3 PM/] }],
  ] },
  { id: "curly", turns: [["I’d like a silent TV that reminds me to stretch at 3pm on weekdays, it shouldn’t make any noise", { exclude: ["sound"], rules: [["15:00", WORK, "Stretch"]], off: SILENT }]] },
  { id: "loud", turns: [["A desk clock that reminds me to drink water every hour from 9 to 5 on weekdays", { exclude: [], rules: [["60m 09:00-17:00", WORK, "Drink water"]], on: ["clock", "alarm-sound", "dismiss-button"], says: [/sound the alarm/] }]] },
  { id: "pills", turns: [["Remind me to take my pills at 8:30am every day", { rules: [["08:30", ALL, "Take my pills"]], on: ["clock", "alarm-sound", "dismiss-button"] }]] },
  { id: "two-times", turns: [["A silent pod that reminds me to stretch at 10 am and 3 pm on weekdays", { exclude: ["sound"], rules: [["10:00", WORK, "Stretch"], ["15:00", WORK, "Stretch"]], body: "pod", off: SILENT }]] },
  { id: "bare-hour", turns: [["A silent TV that reminds me to stretch at 3", { rules: [["15:00", ALL, "Stretch"]], says: [/3 meaning 3 PM/] }]] },
  { id: "vague-time", turns: [["A silent TV that reminds me to stretch in the afternoon", { rules: [["15:00", ALL, "Stretch", "?"]], says: [/draft/, /What time/] }]] },
  { id: "once", turns: [["A silent TV that reminds me to call the bank tomorrow at 3 pm", { rules: [["15:00", ALL, "Call the bank", "?"]], says: [/draft/] }]] },
  { id: "corrected", turns: [["A silent TV that reminds me to stretch at 3 pm, no wait, 4 pm on weekdays", { rules: [["16:00", WORK, "Stretch"]] }]] },
  { id: "keep", turns: [["A silent TV that reminds me to stretch at 3 pm on weekdays until I dismiss it", { exclude: ["sound"], rules: [["15:00", WORK, "Stretch"]], on: ["dismiss-button"], off: SILENT, says: [/until you press the button/] }]] },
  { id: "keep-later", turns: [
    ["A silent TV that reminds me to stretch at 3 pm on weekdays", { exclude: ["sound"], off: ["dismiss-button"], says: [/after a minute/] }],
    ["Keep it until I dismiss it", { exclude: ["sound"], rules: [["15:00", WORK, "Stretch"]], on: ["dismiss-button"], off: SILENT }],
  ] },
  { id: "no-button", turns: [["A clock with no button that reminds me to stretch at 3 pm", { exclude: ["button"], rules: [["15:00", ALL, "Stretch"]], off: ["dismiss-button"] }]] },
  { id: "no-buzzer-only", turns: [["A retro TV clock without a buzzer", { exclude: ["buzzer"], on: ["clock"], off: ["alarm-sound"], body: "retro-tv" }]] },
  { id: "list", turns: [["A clock with a face, but no buzzer, voice or motion", { exclude: ["buzzer", "voice", "motion"], on: ["clock", "face"], off: [...SILENT, "nod"] }]] },
  { id: "silent-reminders", turns: [["A silent reminder buddy", { exclude: ["sound"], on: ["clock", "reminders", "dismiss-button"], off: SILENT }]] },
  { id: "contradiction", turns: [["A silent clock that talks to me", { exclude: ["sound"], on: ["clock"], off: SILENT, blocked: ["speech"], says: [/Which matters more/] }]] },
  { id: "only-contradiction", turns: [["A silent bot that speaks", { exclude: ["sound"], off: SILENT, blocked: ["speech"], says: [/Which matters more/] }]] },
  { id: "not-silent", turns: [["A clock that should not be silent, with an alarm", { exclude: [], on: ["clock", "alarm-sound"] }]] },
  { id: "quiet-room", turns: [["A clock with a face for my quiet office", { exclude: [], on: ["clock", "face"] }]] },
  { id: "other-printer", turns: [["A desk clock. I have an Anycubic Kobra 2 printer", { on: ["clock"], printer: null, says: [/Anycubic Kobra 2/] }]] },
  { id: "prusa", turns: [["A desk clock printed on my Prusa MK4S, under $60", { on: ["clock"], printer: "prusa-mk4s", budget: 60 }]] },
  { id: "tight", turns: [["A talking robot that nods, under $20", { on: ["speech", "nod"], budget: 20, says: [/over your \$20 budget/] }]] },
  { id: "ruled-later", turns: [
    ["A clock that reminds me of things and nods", { exclude: [], on: ["clock", "reminders", "alarm-sound", "nod"] }],
    ["remove the buzzer", { exclude: ["buzzer"], on: ["clock", "reminders", "nod"], off: ["alarm-sound"], says: [/buzzer/i] }],
    ["add a face", { exclude: ["buzzer"], on: ["face", "reminders"], off: ["alarm-sound"] }],
  ] },
  { id: "lifted", turns: [
    ["A silent clock", { exclude: ["sound"], on: ["clock"], off: SILENT }],
    ["add a speaker", { exclude: ["buzzer"], on: ["clock", "speech"], off: ["alarm-sound"], says: [/no longer ask for no sound/] }],
  ] },
  { id: "time-later", turns: [
    ["A silent TV clock", { exclude: ["sound"], on: ["clock"], off: SILENT }],
    ["remind me to stretch at 3 pm on weekdays", { rules: [["15:00", WORK, "Stretch"]], off: [...SILENT, "dismiss-button", "reminders"] }],
    ["remind me to stretch at 3 pm on weekdays", { rules: [["15:00", WORK, "Stretch"]], says: [/Nothing in your design changed/] }],
    ["remove the stretch reminder", { rules: [], on: ["clock"], says: [/Removed “Stretch”/] }],
  ] },
  { id: "days-later", turns: [
    ["A silent TV that reminds me to stretch at 3 pm", { rules: [["15:00", ALL, "Stretch"]] }],
    ["only on Mondays and Fridays", { rules: [["15:00", [1, 5], "Stretch"]] }],
    ["make it say Stand up", { rules: [["15:00", [1, 5], "Stand up"]] }],
    ["turn the reminder off", { rules: [["15:00", [1, 5], "Stand up", "?"]], on: ["clock"] }],
  ] },
  { id: "which-one", turns: [
    ["A silent TV that reminds me to stretch at 10 am and drink water at 3 pm", { rules: [["10:00", ALL, "Stretch"], ["15:00", ALL, "Drink water"]] }],
    ["move the reminder to 4 pm", { rules: [["10:00", ALL, "Stretch"], ["15:00", ALL, "Drink water"]], says: [/Which one/] }],
    ["move the water reminder to 4 pm", { rules: [["10:00", ALL, "Stretch"], ["16:00", ALL, "Drink water"]] }],
  ] },
  { id: "shown-words", turns: [["A silent pod that shows \"Go home\" at 17:30 Monday to Friday", { exclude: ["sound"], rules: [["17:30", WORK, "Go home"]], body: "pod", on: ["clock"] }]] },
  { id: "cant", turns: [["A silent TV that reminds me to stretch at 3 pm and waters my plants", { exclude: ["sound"], rules: [["15:00", ALL, "Stretch"]], says: [/can't build/] }]] },
  { id: "budget-later", turns: [
    ["A silent clock", { exclude: ["sound"] }],
    ["my budget is $45", { budget: 45, says: [/\$45/] }],
  ] },
  { id: "question", turns: [
    ["A silent clock", { exclude: ["sound"] }],
    ["Can it have a buzzer?", { exclude: ["sound"], off: SILENT }],
    ["why is there no sound?", { exclude: ["sound"], off: SILENT }],
  ] },
];
