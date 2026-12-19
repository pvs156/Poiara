import type { ProjectDoc } from "@/model/project";

export type BotTest = { id: "time" | "beep" | "nod" | "reminder" | "face"; question: string; onNo: string[] };

export function testsFor(p: ProjectDoc): BotTest[] {
  const on = new Set(p.features.filter((f) => f.enabled).map((f) => f.id));
  const pin = (partId: string, partPin: string) => p.pins.find((x) => x.partId === partId && x.partPin === partPin)?.boardPin ?? "?";
  const out: BotTest[] = [];
  if (on.has("clock"))
    out.push({
      id: "time",
      question: "Does the screen show the right time?",
      onNo: [
        "Blank screen: check the display's 4 wires — VCC to 3V3, GND to GND, SDA (blue) to " + pin("oled-1.3-sh1106", "SDA") + ", SCL (yellow) to " + pin("oled-1.3-sh1106", "SCL") + ".",
        "Says “syncing time…”: the bot isn't on Wi-Fi yet — redo step 9.",
        "Wrong hour: open http://poiara.local and set your time zone at the bottom of the page.",
      ],
    });
  if (on.has("face") && !on.has("clock"))
    out.push({ id: "face", question: "Do you see two blinking eyes?", onNo: ["Check the display's 4 wires, then unplug and replug the USB cable."] });
  if (on.has("dismiss-button") && on.has("alarm-sound"))
    out.push({
      id: "beep",
      question: "Press the button. Does it beep?",
      onNo: [
        `No beep: check the buzzer's + wire is on ${pin("buzzer-passive-12mm", "+")} and its − wire on GND.`,
        `Still nothing: check the button wire is on ${pin("button-tact-12mm", "A")} and the other leg on GND. Reseat the button in its hole.`,
      ],
    });
  if (on.has("nod"))
    out.push({
      id: "nod",
      question: "Does the head nod when the bot starts or when you press the button?",
      onNo: [
        `Check the servo's signal wire is on ${pin("servo-sg90", "Signal")}, red on 5V and brown/black on GND.`,
        "Head moves but hits the body: the horn is off-centre — unplug, remove the pin, re-seat the horn straight, refit.",
        "It buzzes but doesn't move: the pin is too tight. Sand it lightly.",
      ],
    });
  if (on.has("reminders"))
    out.push({
      id: "reminder",
      question: "On your phone, open http://poiara.local and add a reminder for one minute from now. When it fires, does it show the text" + (on.has("alarm-sound") ? ", beep" : "") + (on.has("nod") ? " and nod" : "") + "?",
      onNo: [
        "The page won't open: use the IP address the screen showed after Wi-Fi connected (e.g. http://192.168.1.42).",
        "It fired at the wrong time: set your time zone at the bottom of the page.",
        "Press the button to dismiss a reminder.",
      ],
    });
  return out;
}
