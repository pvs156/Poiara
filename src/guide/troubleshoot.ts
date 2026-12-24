import type { ProjectDoc } from "@/model/project";
import { isKit } from "@/geometry/kit/layout";
import { after, kitFixes } from "./kitFixes";
import { botAddress, buildGuide, type GuideStep } from "./steps";

export type BotTest = { id: "time" | "beep" | "nod" | "reminder" | "face" | "chime" | "voice"; question: string; onNo: string[]; /** The wording before a change of words alone: an answer given then still counts. */ was?: { question: string; onNo: string[] } };

/** "step 9, Connect to Wi-Fi": the number the guide rail shows (the step's section), or null if this design's guide has no such step. */
export function stepRef(steps: GuideStep[], id: string): string | null {
  const s = steps.find((x) => x.id === id);
  return s ? `step ${s.section}, ${s.title}` : null;
}

export function testsFor(p: ProjectDoc, steps: GuideStep[] = buildGuide(p)): BotTest[] {
  const wifiRef = stepRef(steps, "wifi");
  const on = new Set(p.features.filter((f) => f.enabled).map((f) => f.id));
  const pin = (partId: string, partPin: string) => p.pins.find((x) => x.partId === partId && x.partPin === partPin)?.boardPin ?? "?";
  const out: BotTest[] = [];
  // With the power hub, power and ground go to its pin rows, not the board.
  const hub = p.parts.some((x) => x.partId === "power-hub");
  const rail = (r: string) => (hub ? `the power hub's ${r} pins` : r);
  const restarts = "The bot restarts when it nods or speaks: use the 5V 3A adapter, not a laptop port.";
  const kit = isKit(p.parts) ? kitFixes(p, steps, stepRef) : null;
  const tftPart = (["ips-2.4-st7789", "ips-1.69-st7789"] as const).find((id) => p.parts.some((x) => x.partId === id));
  if (on.has("speech"))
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
    const fixes = (last: string) => [
        kit
          ? after("Blank screen:", kit.screen)
          : tftPart
          ? `Blank screen: check the screen's wires — VCC to ${rail("3V3")}, GND to ${rail("GND")}, SCL (yellow) to ${pin(tftPart, "SCL")}, SDA (blue) to ${pin(tftPart, "SDA")}, and the four green wires (CS, DC, RES, BLK).`
          : "Blank screen: check the display's 4 wires — VCC to " + rail("3V3") + ", GND to " + rail("GND") + ", SDA (blue) to " + pin("oled-1.3-sh1106", "SDA") + ", SCL (yellow) to " + pin("oled-1.3-sh1106", "SCL") + ".",
        ...(tftPart ? ["Screen stays dark but the bot is running: some screens can't take the backlight from a pin. Move the BLK wire to 3V3."] : []),
        `Says “syncing time…”: the bot isn't on Wi-Fi yet${wifiRef ? ` — redo ${wifiRef}` : ""}.`,
        last,
    ];
    out.push({
      id: "time",
      question,
      onNo: fixes(`Wrong hour: on your phone, open ${address} and set your time zone at the bottom of the page.`),
      was: { question, onNo: fixes("Wrong hour: open http://poiara.local and set your time zone at the bottom of the page.") },
    });
  }
  if (on.has("face") && !on.has("clock"))
    out.push({ id: "face", question: "Do you see two blinking eyes?", onNo: [kit ? kit.screen : tftPart ? "Check the screen's 8 wires (VCC, GND, SCL, SDA, RES, DC, CS, BLK), then unplug and replug the board's USB cable." : "Check the display's 4 wires, then unplug and replug the board's USB cable."] });
  if (on.has("dismiss-button") && on.has("alarm-sound"))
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
  if (on.has("nod"))
    out.push({
      id: "nod",
      question: "Does the head nod when the bot starts or when you press the button?",
      onNo: [
        `Check the servo's signal wire is on ${pin("servo-sg90", "Signal")}, red on ${rail("5V")} and brown/black on ${rail("GND")}.`,
        "Head moves but hits the body: the horn is off-centre — unplug, remove the pin, re-seat the horn straight, refit.",
        "It buzzes but doesn't move: the pin is too tight. Sand it lightly.",
        ...(hub ? [restarts] : []),
      ],
    });
  if (on.has("reminders")) {
    const ask = (where: string) => `On your phone, open ${where} and add a reminder for one minute from now. When it fires, does it show the text${on.has("alarm-sound") ? (kit && !on.has("nod") ? " and beep" : ", beep") : ""}${on.has("nod") ? " and nod" : ""}?`;
    const rest = ["It fired at the wrong time: set your time zone at the bottom of the page.", "Press the button to dismiss a reminder."];
    out.push({
      id: "reminder",
      question: ask(address),
      onNo: ["The page won't open: put your phone on the same Wi-Fi as the bot. Then unplug the bot and plug it back in to see its address again. If it gives two, use the one made of numbers.", ...rest],
      was: { question: ask("http://poiara.local"), onNo: ["The page won't open: use the IP address the screen showed after Wi-Fi connected (e.g. http://192.168.1.42).", ...rest] },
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
  return out;
}
