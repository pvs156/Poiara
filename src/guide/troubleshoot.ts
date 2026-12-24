/** What a person checks on the finished bot: one question for each thing this design does, and what to try after a No. Pure. */
import { ruleErrors } from "@/behavior/rules";
import { messageOf, sayWhen } from "@/behavior/say";
import type { ProjectDoc } from "@/model/project";
import type { Action, Rule } from "@/model/v1/behavior";
import { buttonOf } from "@/catalog/roles";
import { isKit } from "@/geometry/kit/layout";
import { after, kitFixes } from "./kitFixes";
import { botAddress, buildGuide, type GuideStep } from "./steps";

type Words = { question: string; onNo: string[] };
export type BotTest = Words & {
  id: "time" | "face" | "chime" | "beep" | "press" | "sound" | "nod" | "reminder" | "voice" | `rule-${string}`;
  /** Earlier wordings, where only the words changed: an answer given then still counts. */
  was?: Words[];
  /** It happens at a time of its own, so the bot can be finished before anyone has seen it. */
  later?: boolean;
  /** The rule it is about, when it is about one. */
  rule?: Rule;
};

/** "step 9, Connect to Wi-Fi": its number in the guide, or null if this design's guide has no such step. */
export function stepRef(steps: GuideStep[], id: string): string | null {
  const i = steps.findIndex((x) => x.id === id);
  return i < 0 ? null : `step ${i + 1}, ${steps[i].title}`;
}

const andList = (w: string[]) => (w.length < 2 ? w.join("") : `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]}`);
/** "show “Stretch” and sound its alarm" */
function doingOf(rule: Rule): string {
  const say = (a: Action): string => (a.kind === "message" ? `show “${messageOf(rule)}”` : a.kind === "happy" ? "smile" : a.kind === "nod" ? "nod" : a.sound === "alarm" ? "sound its alarm" : "play its chime");
  return andList(rule.do.map(say));
}
const upper = (s: string) => s[0].toUpperCase() + s.slice(1);

function ruleTest(rule: Rule): BotTest {
  const does = doingOf(rule);
  const { kind } = rule.when;
  const later = kind === "at" || kind === "every";
  const question = later
    ? `${upper(sayWhen(rule.when))}: does it ${does}?`
    : kind === "startup"
      ? `Does it ${does} when it starts?`
      : kind === "button"
        ? `Press the button. Does it ${does}?`
        : `When a reminder goes off, does it ${does}?`;
  const last = "The bot has the rules from its last install. If you changed them in Behavior since, install again.";
  return { id: `rule-${rule.id}`, question, onNo: later ? ["Check that the screen shows the right time and that it isn't quiet hours.", last] : [last], rule, ...(later ? { later } : {}) };
}

export function testsFor(p: ProjectDoc, steps: GuideStep[] = buildGuide(p)): BotTest[] {
  const wifiRef = stepRef(steps, "wifi");
  const wifiStep = steps.find((x) => x.id === "wifi");
  /** The guide once numbered its steps by section. */
  const oldRef = wifiStep ? `step ${wifiStep.section}, ${wifiStep.title}` : null;
  const broken = new Set(ruleErrors(p).map((e) => e.ruleId));
  const rules = (p.behavior?.rules ?? []).filter((r) => r.on && !broken.has(r.id));
  // A rule for the start or for the button takes the place of what the bot does then by itself.
  const starts = rules.some((r) => r.when.kind === "startup");
  const presses = rules.some((r) => r.when.kind === "button");
  const on = new Set(p.features.filter((f) => f.enabled).map((f) => f.id));
  const pin = (partId: string, partPin: string) => p.pins.find((x) => x.partId === partId && x.partPin === partPin)?.boardPin ?? "?";
  const out: BotTest[] = [];
  // With the power hub, power and ground go to its pin rows, not the board.
  const hub = p.parts.some((x) => x.partId === "power-hub");
  const rail = (r: string) => (hub ? `the power hub's ${r} pins` : r);
  const restarts = "The bot restarts when it nods or speaks: use the 5V 3A adapter, not a laptop port.";
  const kit = isKit(p.parts) ? kitFixes(p, steps, stepRef) : null;
  const tftPart = (["ips-2.4-st7789", "ips-1.69-st7789"] as const).find((id) => p.parts.some((x) => x.partId === id));
  if (on.has("speech") && !starts)
    out.push({
      id: "chime",
      question: "Did it play a chime when it started?",
      onNo: kit
        ? [kit.amp, kit.speaker, kit.restarts]
        : [
            `Check the amplifier's wires: VIN to ${rail("5V")}, GND to ${rail("GND")}, BCLK to ${pin("amp-max98357a", "BCLK")}, LRC to ${pin("amp-max98357a", "LRC")}, DIN to ${pin("amp-max98357a", "DIN")}.`,
            "Check the speaker's two wires are screwed tight into the amplifier's terminals.",
            ...(hub ? [restarts] : []),
          ],
    });
  const address = botAddress(p);
  if (on.has("clock")) {
    const question = "Does the screen show the right time?";
    const words = (last: string, ref: string | null, old: boolean): Words => {
      const [wires, sync] = old ? [" — ", " — "] : [": ", ". To fix that, "];
      return {
        question,
        onNo: [
          kit
            ? after("Blank screen:", kit.screen)
            : tftPart
            ? `Blank screen: check the screen's wires${wires}VCC to ${rail("3V3")}, GND to ${rail("GND")}, SCL (yellow) to ${pin(tftPart, "SCL")}, SDA (blue) to ${pin(tftPart, "SDA")}, and the four green wires (CS, DC, RES, BLK).`
            : `Blank screen: check the display's 4 wires${wires}VCC to ${rail("3V3")}, GND to ${rail("GND")}, SDA (blue) to ${pin("oled-1.3-sh1106", "SDA")}, SCL (yellow) to ${pin("oled-1.3-sh1106", "SCL")}.`,
          ...(tftPart ? ["Screen stays dark but the bot is running: some screens can't take the backlight from a pin. Move the BLK wire to 3V3."] : []),
          `Says “syncing time…”: the bot isn't on Wi-Fi yet${ref ? `${sync}redo ${ref}` : ""}.`,
          last,
        ],
      };
    };
    const zone = (where: string) => `Wrong hour: ${where} and set your time zone at the bottom of the page.`;
    const [onPhone, local] = [zone(`on your phone, open ${address}`), zone("open http://poiara.local")];
    out.push({ id: "time", ...words(onPhone, wifiRef, false), was: [words(onPhone, oldRef, true), words(local, oldRef, true)] });
  }
  if (on.has("face"))
    out.push({ id: "face", question: "Do you see two blinking eyes?", onNo: [kit ? kit.screen : tftPart ? "Check the screen's 8 wires (VCC, GND, SCL, SDA, RES, DC, CS, BLK), then unplug and replug the board's USB cable." : "Check the display's 4 wires, then unplug and replug the board's USB cable."] });
  if (on.has("dismiss-button") && on.has("alarm-sound") && !presses)
    out.push({
      id: "beep",
      question: "Press the button. Does it beep?",
      onNo: [
        kit
          ? kit.sound
          : p.parts.some((x) => x.partId === "amp-max98357a")
          ? "No sound: the speaker plays the beep. Check the amplifier's wires and the speaker's two terminal screws."
          : `No beep: check the buzzer's + wire is on ${pin("buzzer-passive-12mm", "+")} and its − wire on GND.`,
        kit ? after("Still nothing:", kit.button) : `Still nothing: check the button wire is on ${pin("button-tact-12mm", "A")} and the other leg on GND. Reseat the button in its hole.`,
      ],
    });
  const button = !!buttonOf(p.parts);
  if (button && !presses && !on.has("alarm-sound") && !on.has("nod") && on.has("face"))
    out.push({ id: "press", question: "Press the button. Does it smile?", onNo: [kit ? kit.button : `Check the button wire is on ${pin("button-tact-12mm", "A")} and the other leg on GND. Reseat the button in its hole.`] });
  if (on.has("alarm-sound") && !on.has("speech") && !starts && !out.some((t) => t.id === "beep"))
    out.push({
      id: "sound",
      question: "Did it give two short beeps when it started?",
      onNo: [
        "Unplug the bot and plug it back in to hear its start again.",
        kit
          ? kit.sound
          : p.parts.some((x) => x.partId === "amp-max98357a")
          ? "No sound: check the amplifier's wires and the speaker's two terminal screws."
          : `No beeps: check the buzzer's + wire is on ${pin("buzzer-passive-12mm", "+")} and its − wire on GND.`,
      ],
    });
  if (on.has("nod")) {
    const fixes = (off: string) => [
      `Check the servo's signal wire is on ${pin("servo-sg90", "Signal")}, red on ${rail("5V")} and brown/black on ${rail("GND")}.`,
      `Head moves but hits the body: the horn is off-centre${off}, remove the pin, re-seat the horn straight, refit.`,
      "It buzzes but doesn't move: the pin is too tight. Sand it lightly.",
      ...(hub ? [restarts] : []),
    ];
    out.push({
      id: "nod",
      question: `Does the head nod when the bot starts${button && !presses ? ", and when you press the button" : ""}?`,
      onNo: fixes(". Unplug the bot"),
      was: [{ question: "Does the head nod when the bot starts or when you press the button?", onNo: fixes(" — unplug") }],
    });
  }
  if (on.has("reminders")) {
    const ask = (where: string) => `On your phone, open ${where} and add a reminder for one minute from now. When it fires, does it show the text${on.has("alarm-sound") ? (kit && !on.has("nod") ? " and beep" : ", beep") : ""}${on.has("nod") ? " and nod" : ""}?`;
    const time = "It fired at the wrong time: set your time zone at the bottom of the page.";
    const rest = [time, "Press the button to dismiss a reminder."];
    const wontOpen = "The page won't open: put your phone on the same Wi-Fi as the bot. Then unplug the bot and plug it back in to see its address again. If it gives two, use the one made of numbers.";
    out.push({
      id: "reminder",
      question: ask(address),
      onNo: [wontOpen, ...(button ? rest : [time])],
      was: [
        { question: ask(address), onNo: [wontOpen, ...rest] },
        { question: ask("http://poiara.local"), onNo: ["The page won't open: use the IP address the screen showed after Wi-Fi connected (e.g. http://192.168.1.42).", ...rest] },
      ],
    });
  }
  if (on.has("voice"))
    out.push({
      id: "voice",
      question: "Hold the button and ask “What time is it?”. Did it answer?",
      onNo: [
        "Check the bot is on Wi-Fi.",
        "Install again while you're online, so the bot gets its voice key.",
        kit ? kit.mic : `Check the microphone's wires: VDD to ${rail("3V3")}, GND and L/R to ${rail("GND")}, SCK to ${pin("mic-inmp441", "SCK")}, WS to ${pin("mic-inmp441", "WS")}, SD to ${pin("mic-inmp441", "SD")}.`,
        "Keep holding the button while you speak, then let go.",
      ],
    });
  return [...out, ...rules.map(ruleTest)];
}
