/** The few answers worth reading before asking, for the step in hand. The fixes are the ones the guide and the installer already give. Pure. */
import { explainFlashError } from "@/flash/flasher";
import { buildGuide, type GuideStep } from "@/guide/steps";
import { testsFor, type BotTest } from "@/guide/troubleshoot";
import type { ProjectDoc } from "@/model/project";

/** What the build guide's step in hand is for, where that has troubles of its own. */
export type Doing = GuideStep["action"];
export type Answer = { question: string; fixes: string[] };

const DESIGN: Answer[] = [
  { question: "How do I change the robot?", fixes: ["Say what should change in the chat. Undo is next to each change.", "To set sizes by hand, open More, then Adjust."] },
  { question: "Where is my design kept?", fixes: ["In this browser only, until you sign in. Signed in, it is also in your account.", "You can save it as a file: open More, then Export."] },
  { question: "Will it fit my printer?", fixes: ["Open More, then Export, and pick your printer. Every piece is measured against its bed."] },
  { question: "I can’t export it", fixes: ["Open More, then Check. Each problem is listed with what to do about it."] },
];

const INSTALL: Answer[] = [
  { question: "My browser can’t install it", fixes: ["Installing needs Chrome or Edge on a computer.", "To do it by hand, press Download firmware on the install step and follow FLASH.txt."] },
  { question: "I don’t see the robot in the list of ports", fixes: [explainFlashError(new Error("no device")).hint, explainFlashError(new Error("no port selected")).hint] },
  { question: "The install stops or fails", fixes: [explainFlashError(new Error("timeout")).hint, explainFlashError(null).hint] },
];

const WIFI: Answer[] = [
  { question: "I don’t see its Wi-Fi network", fixes: ["Unplug the robot and plug it in again. Its network’s name starts with Poiara-Setup, and it stays open for 15 minutes."] },
  { question: "It doesn’t join my Wi-Fi", fixes: ["Use a 2.4 GHz network: the board can’t use 5 GHz.", "Type the password again. Capital letters count."] },
  { question: "I want to change its Wi-Fi", fixes: ["Plug it in three times, each for less than 10 seconds. Its setup network opens again."] },
];

/** How a check that failed looks to the person. */
const SYMPTOM: Record<Exclude<BotTest["id"], `rule-${string}`>, string> = {
  chime: "There is no chime when it starts",
  time: "The screen is blank, or the time is wrong",
  face: "The eyes don’t show",
  sound: "It doesn’t beep when it starts",
  beep: "The button doesn’t beep",
  press: "The button does nothing",
  nod: "The head doesn’t nod",
  reminder: "A reminder didn’t work",
  voice: "It doesn’t answer when I speak",
};
const symptom = (id: BotTest["id"]): string => (id in SYMPTOM ? SYMPTOM[id as keyof typeof SYMPTOM] : "Something it should do at a set time didn’t happen");
const MOST = 4;
/** Shared texts can have long dashes; here they read as commas. */
const plain = (list: Answer[]): Answer[] => list.slice(0, MOST).map((a) => ({ ...a, fixes: a.fixes.map((f) => f.replace(/\s*—\s*/g, ", ")) }));

export function answersFor(doc: ProjectDoc, doing?: Doing): Answer[] {
  if (doing === "flash") return plain(INSTALL);
  if (doing === "wifi") return plain(WIFI);
  if (doing !== "test") return plain(DESIGN);
  const tests = testsFor(doc, buildGuide(doc)).map((t) => ({ question: symptom(t.id), fixes: t.onNo })).filter((a, i, all) => all.findIndex((b) => b.question === a.question) === i);
  return plain(tests.length ? tests : INSTALL);
}
