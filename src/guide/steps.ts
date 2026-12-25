import type { ProjectDoc, PinAssignment } from "@/model/project";
import type { PartId, PieceName } from "@/model/ids";
import type { AnimSpec, CameraView } from "@/ui/Viewer";
import { getPart } from "@/catalog/parts";
import { STYLES, piecesOf } from "@/geometry/styles";
import { screenOf } from "@/catalog/roles";
import { isKit } from "@/geometry/kit/layout";
import { kitGuide } from "./kitSteps";
import { buyLinks } from "@/catalog/regions";
import { SPEECH_SERVER_LINE, usesSpeechServer } from "@/catalog/features";

/** A wire as a step shows it. `say`: its line, where it takes the whole wiring to word it (./kitSteps.ts). */
export type WirePin = PinAssignment & { say?: string };

export type GuideStep = {
  id: string;
  /** Spec §5.10 step number (1–12). Wiring may span several screens within one section. */
  section: number;
  title: string;
  instructions: string[];
  needs: string[];
  warning?: string;
  scene: {
    pieces: PieceName[];
    parts: PartId[] | "all" | "none";
    highlight?: PartId[];
    highlightPins?: WirePin[];
    /** Wires the text names that are not in `highlightPins`, which a tick's fingerprint covers: these it does not. */
    moreWires?: WirePin[];
    ghost?: boolean;
    exploded?: number;
    nodDeg?: number;
    anim: AnimSpec[];
    camera: CameraView;
  };
  action?: "print" | "flash" | "wifi" | "test";
  /** The step as it was worded before, once or more often, when only the wording changed: a tick made then still counts. */
  was?: Wording | Wording[];
  /** The kit step: where to buy each part, in the project's country. */
  buy?: { partId: PartId; name: string; links: { label: string; url: string }[] }[];
};

type Wording = { instructions: string[]; needs?: string[] };

const has = (p: ProjectDoc, id: PartId) => p.parts.some((x) => x.partId === id);

const PIN_ORDER_WARNING =
  "Screens from different sellers put these pins in a different order. Match the printed labels, not the positions. BL, BLK and LED all mean the backlight.";

const WIRE_NAME: Record<string, string> = { red: "red", black: "black", blue: "blue", yellow: "yellow", orange: "orange", green: "green" };

/** Where a wire ends, in words: the hub's screw terminal, one of its header pins, or a board pin. */
function destination(boardPin: string): string {
  if (!boardPin.startsWith("HUB-")) return `board ${boardPin}`;
  const rail = boardPin.slice(4);
  return rail.endsWith("_IN") ? `the power hub's ${rail.replace("_IN", "")} screw terminal` : `a ${rail} pin on the power hub`;
}

/** The part's end of a wire, as the builder reads it: no internal pin names for the power hub and the USB-C power input. */
function source(partId: PartId, partPin: string): string {
  const rail = partPin.replace(/_(IN|OUT)$/, "").replace(/^VBUS$/, "5V");
  if (partId === "power-hub") return `a ${rail} pin on the power hub`;
  if (partId === "usbc-power-in") return `USB-C power input ${rail} terminal`;
  return `${getPart(partId).name.split(" (")[0]} ${partPin}`;
}

/** The instruction line for one wire. */
export function wireLine(x: WirePin): string {
  return x.say ?? `${WIRE_NAME[x.color] ?? x.color} wire: ${source(x.partId, x.partPin)} → ${destination(x.boardPin)}`;
}

function wireLines(p: ProjectDoc, partId: PartId): string[] {
  return p.pins.filter((x) => x.partId === partId).map(wireLine);
}

/** Every wire the step shows, in the order its text names them. */
export const sceneWires = (step: GuideStep): WirePin[] => [...(step.scene.highlightPins ?? []), ...(step.scene.moreWires ?? [])];

/** The step's wires drawn one after the other, from `after` ms. `wire` is the wire's place in `sceneWires`. */
const drawWires = (partId: PartId, pins: PinAssignment[], after = 0): AnimSpec[] =>
  pins.map((_, wire) => ({ target: partId, kind: "wire", wire, from: after + wire * 400, ms: 700 }));

/** A bot with a screen shows its address there; one without prints it in its log. */
export const hasScreen = (p: ProjectDoc): boolean => screenOf(p.parts) !== null;
export const botAddress = (p: ProjectDoc): string => (hasScreen(p) ? "the address on the bot's screen" : "the address in the bot's log");

/** Getting the bot online, for every bot: its own page asks for the network. */
/** What three parts were called before their names said that they come with pins or wires. */
const NAME_BEFORE: Partial<Record<PartId, string>> = { "amp-max98357a": "MAX98357A I²S amplifier board", "speaker-28mm": "28 mm 8 Ω speaker", "mic-inmp441": "INMP441 I²S microphone board" };

const CONFIGURE_WIFI = "Tap “Configure WiFi”, choose your home network and type its password there — on the bot's own page. Poiara never sees it.";
/** How a bot got on Wi-Fi with the software before this one: a bot that did it that way is still on Wi-Fi. */
const wifiBefore = (screen: boolean): Wording[] => [
  {
    instructions: [
      screen ? "The screen says to join the Wi-Fi network whose name starts with Poiara-Setup." : "The bot is now waiting on the Wi-Fi network whose name starts with Poiara-Setup.",
      "On your phone, open Wi-Fi settings and join it. A setup page opens (if not, tap your phone's “Sign in to network” message).",
      CONFIGURE_WIFI,
      screen
        ? "The bot restarts and shows “Connected”, with its address. Write down the address on the bot's screen: it shows for a few seconds, each time the bot starts."
        : "The bot restarts and prints “Connected” with its address in its log. Write down the address in the bot's log: it is printed each time the bot starts.",
    ],
  },
  {
    instructions: [
      screen ? "The screen says to join a Wi-Fi network called Poiara-Setup." : "The bot opens a Wi-Fi network called Poiara-Setup.",
      "On your phone, open Wi-Fi settings and join Poiara-Setup. A setup page opens (if not, open http://192.168.4.1).",
      CONFIGURE_WIFI,
      "The bot restarts and shows “Connected”, with its address: http://poiara.local.",
    ],
  },
];

function wifiStep(p: ProjectDoc): Pick<GuideStep, "instructions" | "needs"> {
  const screen = hasScreen(p);
  return {
    instructions: [
      screen ? "The screen shows the name of a Wi-Fi network that starts with Poiara-Setup." : "The bot is now waiting on the Wi-Fi network whose name starts with Poiara-Setup.",
      "On your phone, open Wi-Fi settings and join it. If no page opens, go to 192.168.4.1 in your phone's browser.",
      "Pick your home Wi-Fi, type its password and tap Connect. Use 2.4 GHz Wi-Fi. The password stays on the bot: Poiara never sees it.",
      screen ? "The bot does not restart. Its screen says Connected and shows its address: write it down." : "The bot does not restart. It prints Connected and its address in its log: write it down.",
      "Setup closes after 15 minutes. Unplug the bot and plug it in again to reopen it.",
      "Put your phone back on your home Wi-Fi, if it didn't go back by itself.",
      "Open the address on your phone. Under Settings, pick your city to set the bot's time zone, and press Save settings.",
      ...(screen ? ["Picture wrong? Show the test picture on the bot's page. TOP LEFT should be at the top left, and each colour should match its name. If not, use the corrections there."] : []),
      "To change Wi-Fi later, plug the bot in three times, each for less than 10 seconds.",
    ],
    needs: ["Your phone", "Your Wi-Fi name and password"],
  };
}

export function buildGuide(p: ProjectDoc): GuideStep[] {
  if (isKit(p.parts)) return kitGuide(p, wifiStep(p));
  const steps: GuideStep[] = [];
  const oled = has(p, "oled-1.3-sh1106");
  const buzzer = has(p, "buzzer-passive-12mm");
  const button = has(p, "button-tact-12mm");
  const servo = has(p, "servo-sg90");
  // The colour screen: the 2.4" on every new design, the 1.69" on bots already built with it.
  const tftPart: PartId | undefined = (["ips-2.4-st7789", "ips-1.69-st7789"] as const).find((id) => has(p, id));
  const amp = has(p, "amp-max98357a");
  const mic = has(p, "mic-inmp441");
  const style = STYLES[p.shell.styleId];
  const buttonOnHead = p.shell.styleId === "rounded-cube";
  const allPieces: PieceName[] = piecesOf(p);
  const frame = allPieces.includes("frame");
  // The pieces on screen while wiring: the body and, on a nodding body, the head and neck.
  const wirePieces: PieceName[] = allPieces.filter((x) => x !== "back" && x !== "pin");

  const kitLines = [
    "Lay out every part from the parts list and the printed pieces.",
    "Count them against the list: one of each part, a bundle of jumper wires and the small screws.",
  ];
  const kitNeeds = (name: (id: PartId) => string) => [...p.parts.map((x) => `${x.qty}× ${name(x.partId)}`), "Small Phillips screwdriver", "A USB-C cable that carries data (not charge-only)", "A computer with Chrome or Edge", ...(style.nods ? ["2 small cable ties"] : [])];
  steps.push({
    id: "kit",
    section: 1,
    title: "Check your kit",
    instructions: kitLines,
    needs: kitNeeds((id) => getPart(id).name),
    ...(p.parts.some((x) => NAME_BEFORE[x.partId]) ? { was: { instructions: kitLines, needs: kitNeeds((id) => NAME_BEFORE[id] ?? getPart(id).name) } } : {}),
    scene: { pieces: allPieces, parts: "all", exploded: 1, anim: [], camera: "iso" },
    buy: p.parts.map((x) => {
      const part = getPart(x.partId);
      return { partId: x.partId, name: part.name, links: buyLinks(part, p.region ?? "US") };
    }),
  });

  steps.push({
    id: "prep",
    section: 2,
    title: "Prepare the printed pieces",
    instructions: [
      "Remove any support material and brim, especially around the screen window and the holes.",
      servo ? "Test-fit the printed pin: it should slide through the hinge post with a little friction. Sand it lightly if it sticks." : "Check the back plate sits flush in the back opening.",
      ...(style.nods ? ["Screw the neck piece into the head: its two tabs sit inside the head's side walls, one small screw through each side."] : []),
      ...(frame ? [`Press the screen frame into the shallow recess on the front of the ${style.nods ? "head" : "body"}, with a small dab of glue in each corner.`] : []),
      "Test-fit each part in its pocket before wiring anything.",
    ],
    needs: ["Flush cutters or pliers", "Fine sandpaper (optional)", ...(style.nods ? ["2 small screws"] : []), ...(frame ? ["Hot glue"] : [])],
    scene: { pieces: allPieces, parts: "none", exploded: 0.8, anim: [], camera: "iso" },
  });

  steps.push({
    id: "board",
    section: 3,
    title: "Mount the ESP32 board",
    instructions: [
      "Slide the board into the rails on the floor of the body, from the open back.",
      "Push it in until the USB-C port lines up with the back opening — the port must face out the back.",
    ],
    needs: ["ESP32-S3 DevKitC-1 board"],
    scene: { pieces: ["body"], parts: ["esp32s3-devkitc1"], highlight: ["esp32s3-devkitc1"], ghost: true, anim: [{ target: "esp32s3-devkitc1", kind: "slide", from: [0, 70, 0], ms: 1600 }], camera: "iso" },
  });

  if (oled)
    steps.push({
      id: "display",
      section: 4,
      title: "Mount the display",
      instructions: [
        "Turn the head upside down.",
        "Slide the display into the rails behind the screen window, glass facing the window, pins at the top.",
        "It should rest on the small ledge at the bottom of the window.",
      ],
      needs: ['1.3" I²C OLED display'],
      scene: { pieces: ["head"], parts: ["oled-1.3-sh1106"], highlight: ["oled-1.3-sh1106"], ghost: true, anim: [{ target: "oled-1.3-sh1106", kind: "slide", from: [0, 0, -45], ms: 1600 }], camera: "front" },
    });

  // The 2.4" header is on a short edge: pinSide says which side, as seen from the front (landscape). Others: the top.
  const pinSide = tftPart ? getPart(tftPart).extra?.pinSide : undefined;
  const tftPins = pinSide === undefined ? "pins at the top" : `pins on the ${pinSide < 0 ? "left" : "right"} as seen from the front of the bot`;
  if (tftPart)
    steps.push({
      id: "display",
      section: 4,
      title: "Mount the screen",
      instructions: [
        style.nods ? "Turn the head upside down." : "Lay the body face-down.",
        `Slide the screen into the rails behind the window, glass facing the window, ${tftPins}.`,
        "It should rest on the small ledge at the bottom of the window.",
      ],
      needs: [tftPart === "ips-2.4-st7789" ? '2.4" colour screen' : '1.69" colour screen'],
      scene: { pieces: [style.nods ? "head" : "body"], parts: [tftPart], highlight: [tftPart], ghost: true, anim: [{ target: tftPart, kind: "slide", from: style.nods ? [0, 0, -45] : [0, 45, 0], ms: 1600 }], camera: "front" },
    });

  const hub = has(p, "power-hub");
  if (hub) {
    const usbc = has(p, "usbc-power-in");
    const hubPins = p.pins.filter((x) => x.partId === "power-hub");
    const inputPins = p.pins.filter((x) => x.partId === "usbc-power-in");
    const needs = [`${hubPins.length} jumper wires`, ...(usbc ? ["2 jumper wires with one end stripped", "Small screwdriver"] : []), "Hot glue or double-sided tape"];
    const powerStep: GuideStep = {
      id: "power",
      section: 4,
      title: "Mount the power hub",
      instructions: [
        "Press the power hub (the Power distribution board in your kit) into its spot on the floor of the body, header pins facing up, with room above the pins for the jumper wires.",
        "Hold the power hub to the floor with a dab of hot glue or a square of double-sided tape.",
        ...(usbc
          ? [
              "Fit the USB-C power input at the back wall with its socket in the back opening, so the adapter plugs in from outside.",
              "Hold the USB-C power input against its back-wall opening with a dab of hot glue or a square of double-sided tape.",
            ]
          : []),
        "The hub joins every part's power and ground, so no two parts share a pin on the board. First join the hub to the board:",
        ...wireLines(p, "power-hub"),
        ...(usbc
          ? [
              "The next two wires go into screw terminals, so they need bare ends: cut one end off a jumper wire and strip about 6 mm of insulation, once for each wire.",
              ...wireLines(p, "usbc-power-in"),
              "Put each bare end into its terminal and tighten the screw until a gentle tug does not pull it out. The plug end goes on the USB-C power input.",
            ]
          : []),
        "Leave the board's own USB-C port for installing the software; the bot runs from the adapter.",
      ],
      needs: [...needs, ...(usbc ? ["Wire stripper"] : [])],
      warning: "Only a 5V 3A wall adapter goes in the USB-C power input — not a laptop port. Use the adapter or the board's own USB cable, one at a time, never both.",
      scene: {
        pieces: ["body"],
        parts: ["esp32s3-devkitc1", "power-hub", ...(usbc ? (["usbc-power-in"] as PartId[]) : [])],
        highlight: ["power-hub", ...(usbc ? (["usbc-power-in"] as PartId[]) : [])],
        highlightPins: hubPins,
        moreWires: inputPins,
        ghost: true,
        anim: [{ target: "power-hub", kind: "slide", from: [0, 0, 60], ms: 1600 }, ...drawWires("power-hub", [...hubPins, ...inputPins], 1600)],
        camera: "iso",
      },
    };
    // The wire stripper was not listed before.
    steps.push(usbc ? { ...powerStep, was: { instructions: powerStep.instructions, needs } } : powerStep);
  }

  const wireStep = (partId: PartId, section: number, title: string, extra: Partial<GuideStep> = {}): GuideStep => ({
    id: `wire-${partId}`,
    section,
    title,
    instructions: [
      ...(partId === "oled-1.3-sh1106" || (partId === tftPart && style.nods) || (partId === "button-tact-12mm" && buttonOnHead) ? ["Thread these wires down through the round channel in the neck."] : []),
      ...wireLines(p, partId),
      "Push each wire on firmly until it stops; it should not pull off with a gentle tug.",
    ],
    needs: [`${p.pins.filter((x) => x.partId === partId).length} jumper wires`],
    scene: {
      pieces: wirePieces,
      parts: ["esp32s3-devkitc1", ...(hub ? (["power-hub"] as PartId[]) : []), partId],
      highlight: [partId],
      highlightPins: p.pins.filter((x) => x.partId === partId),
      ghost: true,
      anim: drawWires(partId, p.pins.filter((x) => x.partId === partId)),
      camera: "iso",
    },
    ...extra,
  });

  /** The step with a line on where the part goes and what holds it, before its last line. It once had neither. */
  const withPlace = (step: GuideStep, line: string): GuideStep => ({
    ...step,
    instructions: [...step.instructions.slice(0, -1), line, ...step.instructions.slice(-1)],
    needs: [...step.needs, "Hot glue or double-sided tape"],
    was: { instructions: step.instructions, needs: step.needs },
  });

  if (oled)
    steps.push(
      wireStep("oled-1.3-sh1106", 5, "Wire the display", {
        warning: "VCC goes to 3V3, not 5V — 5V can damage the display.",
      }),
    );
  if (tftPart)
    steps.push(
      wireStep(tftPart, 5, "Wire the screen", {
        instructions: [
          ...(style.nods ? ["Thread these wires down through the round channel in the neck."] : []),
          ...wireLines(p, tftPart),
          PIN_ORDER_WARNING,
          "Push each wire on firmly until it stops; it should not pull off with a gentle tug.",
        ],
        warning: "On this screen SCL and SDA are the SPI clock and data, not I²C. VCC goes to 3V3.",
      }),
    );
  if (amp)
    steps.push(
      withPlace(
        wireStep("amp-max98357a", 6, "Wire the speaker", {
          instructions: [
            ...wireLines(p, "amp-max98357a"),
            "Screw the speaker's two wires into the amplifier's + and − terminals.",
            "Press the speaker into the round grille on the right side, cone facing out. A dab of hot glue holds it.",
            "Push each wire on firmly until it stops; it should not pull off with a gentle tug.",
          ],
          warning: "VIN goes to 5V; the speaker sounds weak on 3V3.",
        }),
        "Hold the amplifier board against the inside of the right wall, next to the speaker, with a dab of hot glue or a square of double-sided tape. Its screw terminals face into the body.",
      ),
    );
  if (mic)
    steps.push(
      wireStep("mic-inmp441", 6, "Wire the microphone", {
        instructions: [
          ...wireLines(p, "mic-inmp441"),
          "Fit the microphone behind the small hole on the right side, its sound hole facing the hole. L/R goes to GND.",
          "Push each wire on firmly until it stops; it should not pull off with a gentle tug.",
        ],
      }),
    );
  if (buzzer)
    steps.push(
      withPlace(
        wireStep("buzzer-passive-12mm", 6, "Wire the buzzer", { warning: "The buzzer's + leg (the longer one) goes to the signal pin." }),
        "Fit the buzzer against the inside of the left wall, behind the nine small holes, with its sound hole facing them. Hold it by its edge with a dab of hot glue or a strip of double-sided tape, and keep the sound hole clear.",
      ),
    );
  if (button)
    steps.push(
      wireStep("button-tact-12mm", 6, "Wire the button", {
        instructions: [
          ...wireLines(p, "button-tact-12mm"),
          style.nods ? `Press the button into the hole on top of the ${buttonOnHead ? "head" : "body"} from the inside.` : "Press the button up into the stub on top from the inside; its cap pokes out of the hole.",
          ...(buttonOnHead ? ["Thread these wires down through the round channel in the neck."] : []),
          "Push each wire on firmly until it stops.",
        ],
      }),
    );

  if (style.nods)
    steps.push({
      id: "strain-relief",
      section: 6,
      title: "Tie the wires at the neck",
      instructions: ["Tie the wire bundle with a cable tie on each side of the neck, leaving a little slack so nodding never pulls the wires tight."],
      needs: ["2 small cable ties"],
      scene: { pieces: wirePieces, parts: "all", ghost: true, anim: [], camera: "left" },
    });

  if (servo)
    steps.push({
      id: "servo",
      section: 7,
      title: "Mount and wire the servo",
      instructions: [
        "Slide the servo into its cradle under the top of the body from the open back, shaft pointing toward the middle.",
        "Fix it with two small screws through its mounting tabs.",
        ...wireLines(p, "servo-sg90"),
        "The servo's red wire goes to 5V (the servo needs more power than the 3V3 pins give). Don't attach the horn yet.",
      ],
      needs: ["SG90 micro servo", "2 small screws", "3 jumper wires"],
      scene: {
        pieces: ["body"],
        parts: ["esp32s3-devkitc1", ...(hub ? (["power-hub"] as PartId[]) : []), "servo-sg90"],
        highlight: ["servo-sg90"],
        highlightPins: p.pins.filter((x) => x.partId === "servo-sg90"),
        ghost: true,
        anim: [{ target: "servo-sg90", kind: "slide", from: [0, 60, 0], ms: 1600 }, ...drawWires("servo-sg90", p.pins.filter((x) => x.partId === "servo-sg90"), 1600)],
        camera: "iso",
      },
    });

  steps.push({
    id: "flash",
    section: 8,
    title: "Install the software",
    instructions: [
      "If the power adapter is plugged in, unplug it first.",
      "Plug the board into your computer with the USB-C cable.",
      "Press “Install to my bot” and pick the port that appears.",
      "Wait for the bar to reach 100% — about a minute. The bot restarts on its own.",
      ...(usesSpeechServer(p.features.filter((f) => f.enabled).map((f) => f.id)) ? [SPEECH_SERVER_LINE] : []),
    ],
    needs: ["USB-C data cable", "Chrome or Edge"],
    action: "flash",
    scene: { pieces: ["body"], parts: ["esp32s3-devkitc1"], highlight: ["esp32s3-devkitc1"], ghost: true, anim: [], camera: "back" },
  });

  steps.push({
    id: "wifi",
    section: 9,
    title: "Connect to Wi-Fi",
    ...wifiStep(p),
    was: wifiBefore(hasScreen(p)),
    action: "wifi",
    scene: { pieces: wirePieces, parts: oled ? ["oled-1.3-sh1106"] : tftPart ? [tftPart] : "none", highlight: oled ? ["oled-1.3-sh1106"] : tftPart ? [tftPart] : [], anim: [], camera: "front" },
  });

  if (servo)
    steps.push({
      id: "head",
      section: 10,
      title: "Centre the servo and attach the head",
      instructions: [
        "Keep the bot powered for a moment: the software has set the servo to its centre (90°). Then unplug it.",
        "Press the single-arm horn into the pocket on the left side of the neck.",
        "Lower the neck through the opening in the top of the body and push the horn onto the servo shaft, with the head facing straight forward.",
        "Slide the printed pin through the hinge post into the neck from the right side.",
        "Screw the horn to the shaft with the small screw from the servo bag.",
      ],
      needs: ["Servo horn and its screw", "Printed pin"],
      scene: {
        pieces: ["body", "head", "neck", "pin"],
        parts: "none",
        anim: [
          { target: "head", kind: "slide", from: [0, 0, 45], ms: 1800 },
          { target: "pin", kind: "slide", from: [40, 0, 0], ms: 2400 },
        ],
        camera: "left",
      },
    });

  // Without a servo there is no hinge post, horn or pin: the printed pieces have nothing that holds the neck.
  if (style.nods && !servo) {
    const gap = `${+p.shell.params.neckGap.toFixed(1)} mm`;
    steps.push({
      id: "fixed-head",
      section: 10,
      title: "Glue the head to the body",
      instructions: [
        "Unplug the bot.",
        "Lower the neck through the opening in the top of the body, with the head facing straight forward. Guide the wires in so none is pinched.",
        `Put a support ${gap} high under the head on each side, so the head sits level ${gap} above the body.`,
        "Run hot glue along both sides of the neck where it passes through the opening: from above, then from below through the open back.",
        "Leave it until the glue is cold and hard. Then take the supports out and check that the head does not move.",
      ],
      needs: ["Hot glue", `2 supports, each ${gap} high: stacked coins or folded card`],
      warning: "This design has no servo, so only the glue holds the head up. Pick the bot up by its body, not its head.",
      scene: { pieces: ["body", "head", "neck"], parts: "none", anim: [{ target: "head", kind: "slide", from: [0, 0, 45], ms: 1800 }], camera: "left" },
    });
  }

  steps.push({
    id: "close",
    section: 11,
    title: "Close the shell",
    instructions: ["Tuck the wires in so nothing presses on the board.", hub ? "Fit the back plate — its openings line up with the board's USB-C port and the USB-C power input." : "Fit the back plate — the USB-C opening lines up with the board's port.", "Screw it on with 4 small screws. Don't overtighten."],
    needs: ["Back plate", "4 small screws", "Screwdriver"],
    scene: { pieces: allPieces, parts: "none", anim: [{ target: "back", kind: "slide", from: [0, 60, 0], ms: 1600 }], camera: "back" },
  });

  steps.push({
    id: "test",
    section: 12,
    title: "Test it",
    instructions: [hub ? "Plug the 5V 3A adapter into the USB-C power input at the back." : "Plug the bot into USB power.", "Answer each check below. Any “No” opens a short fix list for that part."],
    needs: [hub ? "5V 3A USB-C power adapter" : "USB power"],
    action: "test",
    scene: { pieces: allPieces, parts: "none", nodDeg: 0, anim: servo ? [{ target: "head", kind: "rotate", from: 20, ms: 1200 }] : [], camera: "iso" },
  });

  return steps;
}
