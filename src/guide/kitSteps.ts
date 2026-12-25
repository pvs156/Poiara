/**
 * The guide for a bot made from the current parts: the order `checkAssembly` tries on the real solids (src/geometry/kit/plan.ts),
 * in words for someone who has never built anything. Wires are named as they are printed, and by where they are, because the
 * numbers on the board are on its other side while it is wired.
 */
import type { ProjectDoc } from "@/model/project";
import type { PartId, PieceName } from "@/model/ids";
import { placeText, printed } from "@/catalog/boardPins";
import { getPart } from "@/catalog/parts";
import { SPEECH_SERVER_LINE, usesSpeechServer } from "@/catalog/features";
import { KIT_BOARD, KIT_BUTTON, KIT_BUZZER, KIT_SCREEN } from "@/geometry/kit/layout";
import { measureFirst, measureLine } from "@/geometry/kit/measure";
import { hasFrame, piecesOf } from "@/geometry/styles";
import { toolsFor } from "@/commission/tools";
import { buyLinks } from "@/catalog/regions";
import { wireTurns } from "@/geometry/kit/wires";
import type { GuideStep, WirePin } from "./steps";

type AnimSpec = GuideStep["scene"]["anim"][number];

/** A piece as the guide calls it. */
export const PIECE_NAME: Record<PieceName, string> = { body: "body", head: "head", neck: "neck piece", back: "back plate", pin: "pin", frame: "screen frame", "board-clamp": "board clamp", "screen-clamp": "screen clamp", "button-holder": "button holder" };
const AMP: PartId = "amp-max98357a", SPEAKER: PartId = "speaker-28mm", MIC: PartId = "mic-inmp441";
const listOf = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** The part's end of a wire, in words. */
function from(partId: PartId, pin: string): string {
  if (partId === KIT_SCREEN) return `Screen cable, the wire from ${pin}`;
  if (partId === KIT_BUTTON) return `Button cable, the ${pin} wire`;
  if (partId === KIT_BUZZER) return `Buzzer, ${pin === "leg 1" ? "either leg" : "the other leg"}`;
  return `${partId === MIC ? "Microphone" : "Amplifier"} ${pin}`;
}

/** Every wire with the words for it, each on a pin of its own, in the order they are pushed on. */
export function kitWirePins(p: Pick<ProjectDoc, "pins">): WirePin[] {
  return wireTurns(p.pins).flatMap((t) => t.pins).map(({ pin: x, socket: s }) => ({ ...x, say: `${from(x.partId, x.partPin)} → pin ${printed(x.boardPin)} on the board (${s ? placeText(s) : "no free pin"})` }));
}

export function kitGuide(p: ProjectDoc, wifi: Pick<GuideStep, "instructions" | "needs">): GuideStep[] {
  const has = (id: PartId) => p.parts.some((x) => x.partId === id);
  const [amp, mic, buzzer, button, screen] = [has(AMP), has(MIC), has(KIT_BUZZER), has(KIT_BUTTON), has(KIT_SCREEN)];
  const pod = p.shell.styleId === "pod";
  const pieces = piecesOf(p);
  const frame = hasFrame(p.shell.params, p.parts);
  const wires = kitWirePins(p);
  const of = (id: PartId) => wires.filter((w) => w.partId === id);
  const steps: GuideStep[] = [];
  const add = (s: GuideStep) => void steps.push(s);
  const only = (...names: PieceName[]) => names.filter((n) => pieces.includes(n));
  const slide = (target: AnimSpec["target"], at: [number, number, number]): AnimSpec => ({ target, kind: "slide", from: at, ms: 1600 });
  /** A step's wires drawn one after the other. `wire` is the wire's place in the step. */
  const draw = (pins: WirePin[]): AnimSpec[] => pins.map((x, wire) => ({ target: x.partId, kind: "wire", wire, from: wire * 400, ms: 700 }));
  const screws = (n: number) => `${n} small screws`;
  const DRIVER = "Small Phillips screwdriver", GLUE = "Hot glue gun with a glue stick";

  add({
    id: "print",
    section: 2,
    title: "Print the body",
    instructions: [
      "The files are in the print folder of your build pack. With a print shop: send them that folder. PRINT-SHOP.html in it is the order, with a picture of every piece.",
      `Print the small fit-test pieces first, and try your ${listOf([...(screen ? ["screen"] : []), "board", ...(button ? ["button"] : [])])} in them. “Fit test first” in PRINT-SETTINGS.txt says how for each piece. If something doesn't fit, stop and measure it.`,
      `Then print the rest: ${listOf(pieces.map((n) => PIECE_NAME[n]))}. A clamp${button ? " or a holder" : ""} that fitted in the test is the real one: keep it. The files already lie the way they print, so don't turn them.`,
      "The settings for your own printer are in PRINT-SETTINGS.txt too, with an estimate of the hours and the plastic.",
    ],
    needs: ["3D printer with filament", "Flush cutters or pliers", DRIVER, "A few small screws", "USB-C data cable"],
    action: "print",
    scene: { pieces, parts: "none", exploded: 0.8, anim: [], camera: "iso" },
  });

  add({
    id: "prep",
    section: 2,
    title: "Prepare the printed pieces",
    instructions: [
      pod
        ? `Take out all the supports: the layer in the shallow recess round the screen window${button ? ", what is left under the ring on top, and what is under the dish of the button holder" : ""}. The recess has to be empty and flat. Its floor is only 1 mm thick, so peel gently.`
        : "Take out all the supports under the two flat roofs, inside the body and the head.",
      "Take off any brim and loose strings, especially in the screen window, the slots and the holes.",
      `Turn a screw about 5 mm into each narrow screw hole and take it out again, so it goes in easily later${pod ? `: the four posts at the open back, and where the clamps${button ? " and the button holder" : ""} go` : ""}. The wide holes, in the pieces that are screwed on, need nothing.`,
      ...(frame ? [`Press the screen frame into the shallow recess on the front of the ${pod ? "body" : "head"}, with a small dab of glue in each corner.`] : []),
      "Lay the back plate on the open back of the body, its shelf inside. It rests on the edge of the body, not in it, and its four holes line up with the four posts inside. Take it off again.",
    ],
    needs: ["Flush cutters or pliers", "Small file or sandpaper", DRIVER, "1 small screw", ...(frame ? [GLUE] : [])],
    scene: { pieces, parts: "none", exploded: 0.8, anim: [], camera: "iso" },
  });

  const sounds = ([[SPEAKER, amp], [KIT_BUZZER, buzzer], [MIC, mic]] as const).filter(([, on]) => on).map(([id]) => id);
  if (sounds.length) {
    const up = pod ? "Lay the body on its front, with the open back up." : "Stand the body on the table, with its open back towards you.";
    const jumpers = sounds.flatMap(of).length;
    add({
      id: "sound",
      section: 3,
      title: `Put in the ${listOf(sounds.map((id) => (id === SPEAKER ? "speaker" : id === MIC ? "microphone" : "buzzer")))}`,
      instructions: [
        up,
        ...(buzzer ? ["Push a jumper wire onto each leg of the buzzer, then pull gently. If one slides off, fold the end of that leg back on itself to make it thicker, and push the wire on again. The two legs must not touch each other. The buzzer works either way round.", `Find the wall with the nine small holes${pod ? ": with the top of the body away from you, it is on your right" : ": seen from the open back, it is on your right"}. Slide the buzzer down into the holder there, its flat side with the hole against the wall.`] : []),
        ...(amp ? ["Slide the speaker down into its holder on the right wall as you look at the front, its cone against the round grille. Let its two wires hang out of the back."] : []),
        ...(mic
          ? [
              "Push six jumper wires onto the microphone's pins, each in another colour. Write down which colour is on which pin: VDD, GND, L/R, SCK, WS and SD.",
              `Slide the microphone's edge down into its two grooves on the left wall as you look at the front, its pins pointing ${pod ? "up to the roof" : "to the open back"}. If its pins are on the other face, turn it round: it fits both ways.`,
            ]
          : []),
        `Give ${[buzzer, amp, mic].filter(Boolean).length > 1 ? "each one" : "it"} a gentle tug: it should stay in its holder. Then put a small dab of glue where it went in. Keep glue off the sound holes.`,
      ],
      needs: [...(jumpers ? [`${jumpers} jumper wires`] : []), GLUE, ...(mic ? ["Pen and paper"] : [])],
      scene: { pieces: only("body"), parts: sounds, highlight: sounds, ghost: true, anim: sounds.map((id) => slide(id, pod ? [0, 70, 0] : [0, 60, 12])), camera: "back" },
    });
  }

  const buttonStep: GuideStep = {
    id: "button",
    section: 4,
    title: "Put in the button",
    instructions: [
      "Take the separate cable with three female plugs, not one from the button's pack. Push it into the white socket on the button's small board until it clicks. It goes in only one way.",
      `${pod ? "Turn the button holder so the wide shallow dish faces up. Lay the button's board over the dish" : "Lay the button's board on the tower of the neck piece"}: cap up, white socket ${pod ? "on the side of the holder's two ears" : "to the back"}.`,
      "Fix it with two small screws through the holes in its board. Don't overtighten.",
      ...(pod ? ["Lay the body on its front. Bring the holder in from the open back and slide it against the wall at the top, so the cap pokes out of the hole on top.", "Fix the holder's two ears to the ribs under the roof with two small screws, from the open back.", "Press the cap from outside: it should click and come back."] : ["Press the cap: it should click and come back."]),
    ],
    needs: ["The button and its cable", screws(pod ? 4 : 2), DRIVER],
    warning: "The cables in the button's own pack have pins at their end and don't fit the board. Use the cable with female plugs from the list.",
    scene: { pieces: only(...((pod ? ["body", "button-holder"] : ["neck"]) as PieceName[])), parts: [KIT_BUTTON], highlight: [KIT_BUTTON], ghost: true, anim: [slide(KIT_BUTTON, pod ? [0, 60, 0] : [0, 0, 45])], camera: pod ? "back" : "iso" },
  };
  const screenStep: GuideStep = {
    id: "screen",
    section: 4,
    title: "Put in the screen",
    instructions: [
      "Take a photo of the labels next to the white socket on the screen's back: you wire by them later.",
      "Push the screen's cable into the white socket on its back until it clicks. It goes in only one way.",
      ...(pod
        ? ["Lay the body on its front, its top away from you.", "Peel the film off the glass, and don't touch the glass after that.", "Lay the screen in with its glass down, its cable on your left, and its top edge a little high.", "Slide it down until its lower edge is under the lip.", "Hold the screen clamp with its raised bar down. The bar hooks over the screen's top edge, just outside it; the two holes are further out, over their posts. Fix it with two small screws.", "Move the screen a little with a finger. If it rattles, take the clamp off, stick a piece of foam tape where it presses on the screen, and put it back."]
        : ["Peel the film off the glass, and don't touch the glass after that.", "Hold the screen against the front of the neck piece, glass to the front, its socket on the right as seen from the front.", "The four brass posts on its back go round the neck piece's arms. Hold it there: the head keeps it in place in the next step."]),
    ],
    needs: ["The screen and the cable from its box", ...(pod ? [screws(2), DRIVER, "Foam tape"] : [])],
    warning: "Hold the screen by its edges. Don't press on the glass.",
    scene: { pieces: only(...((pod ? ["body", "screen-clamp"] : ["neck"]) as PieceName[])), parts: [KIT_SCREEN], highlight: [KIT_SCREEN], ghost: true, anim: [slide(KIT_SCREEN, pod ? [0, 60, 2] : [0, -45, 0])], camera: pod ? "back" : "front" },
  };
  // The Pod's screen lies behind the button's holder; under a head the button's tower is easier to reach without the screen.
  if (pod) steps.push(...(screen ? [screenStep] : []), ...(button ? [buttonStep] : []));
  else steps.push(...(button ? [buttonStep] : []), ...(screen ? [screenStep] : []));

  if (!pod) {
    const own = [...(screen ? [KIT_SCREEN] : []), ...(button ? [KIT_BUTTON] : [])];
    add({
      id: "head-on",
      section: 5,
      title: "Put the head on the neck piece",
      instructions: [
        `Slide the head down over the neck piece${button ? ", so the button's cap comes up through the hole on top" : ""}.`,
        "Fix it with four small screws, two through each side of the head.",
        ...(screen ? ["Look at the front: the picture area should sit in the middle of the window."] : []),
        ...(own.length ? [`Pull the ${own.length > 1 ? "cables" : "cable"} down through the opening in the bottom of the neck piece.`] : []),
      ],
      needs: [screws(4), DRIVER],
      scene: { pieces: only("head", "neck", "frame"), parts: own, highlight: [], ghost: true, anim: [{ target: "head", kind: "slide", from: [0, 0, 60], ms: 1800 }], camera: "iso" },
    });
    add({
      id: "neck-on",
      section: 5,
      title: "Put the head on the body",
      instructions: [
        ...(own.length ? [`Feed the ${own.length > 1 ? "cables" : "cable"} down through the opening in the top of the body, and out of the open back.`] : []),
        "Lower the neck piece into the opening until the head stands on it, facing the front. Take care that no wire is pinched.",
        "From the open back, turn two small screws forward through the neck piece's tab, just under the roof.",
        "Lift the bot a little by its head: nothing should move.",
      ],
      needs: [screws(2), DRIVER],
      scene: { pieces: only("body", "head", "neck", "frame"), parts: own, highlight: [], ghost: true, anim: [{ target: "head", kind: "slide", from: [0, 0, 45], ms: 1800 }], camera: "back" },
    });
  }

  // Before the board goes in: on its shelf it lies on its two small buttons, and some computers need them to be pressed.
  add({
    id: "flash",
    section: 6,
    title: "Install the software",
    instructions: [
      "Do this with only the board: its two small buttons, BOOT and RESET, can't be reached once it is in the bot.",
      "Lay it on something that is not metal, such as a wooden table or a sheet of paper.",
      "Plug the USB-C cable into the board and into your computer. This one port installs the software now, and powers the bot later.",
      "Press “Install to my bot” and pick the port that appears. If two are listed, pick USB Single Serial, CH343 or CP210x.",
      "Wait for the bar to reach 100%: about a minute.",
      "Nothing is connected to the board yet, so nothing else happens. Unplug the cable.",
      ...(usesSpeechServer(p.features.filter((f) => f.enabled).map((f) => f.id)) ? [SPEECH_SERVER_LINE] : []),
    ],
    needs: ["The board", "USB-C data cable", "A computer with Chrome or Edge"],
    action: "flash",
    scene: { pieces: only("back"), parts: [KIT_BOARD], highlight: [KIT_BOARD], ghost: true, anim: [], camera: "iso" },
  });

  add({
    id: "board",
    section: 6,
    title: "Put the board on the back plate",
    instructions: [
      "Look at the numbers printed next to the board's pins now, and take a photo: they are on the underside once it is in.",
      "Stand the back plate up on the table with its shelf away from you, so its opening faces you. The picture looks at it from the other side. If it falls over, lean it on something heavy.",
      "Turn the board over: pins up, USB port towards you.",
      "Lay it on the shelf a few millimetres away from the plate. Then push it towards you until its edge is under the lip and the USB port shows in the opening.",
      "Check that its far end lies on both rests. If it hangs short of them, move it back a little, away from the plate.",
      "Hold the board clamp with its raised bar down. The bar hooks over the board's far end, just outside it; the two holes are further out, over their posts. Fix it with two small screws.",
      "Try the USB cable, with its other end in nothing: it should go in straight from outside. Take it out again: no cable is in while you wire.",
    ],
    needs: ["The board", screws(2), DRIVER, "USB-C data cable"],
    warning: "Lay the board down gently: its pins are sharp and bend easily.",
    scene: { pieces: only("back", "board-clamp"), parts: [KIT_BOARD], highlight: [KIT_BOARD], ghost: true, anim: [slide(KIT_BOARD, [0, 0, 45])], camera: "iso" },
  });

  const HOLD = "Stand the body up, its open back towards you. Hold the back plate between you and the body, with the USB port towards you. Left and right below are as you see them then.";
  const PUSH = "Push each plug down until it stops. One pin takes one wire. A gentle tug should not pull it off.";
  const CLOSER = "Work down the list: it starts at the far end of the board. Slide the back plate closer as you go.";
  const wired = (ids: PartId[], title: string, own: { before?: string[]; after?: string[]; needs?: string[]; warning?: string }): void => {
    const mine = wires.filter((w) => ids.includes(w.partId));
    if (!mine.length) return;
    add({
      id: `wire-${ids[0]}`,
      section: 7,
      title,
      instructions: [...(own.before ?? [HOLD, CLOSER]), ...mine.map((w) => w.say!), ...(own.after ?? []), PUSH],
      needs: own.needs ?? [],
      ...(own.warning ? { warning: own.warning } : {}),
      scene: { pieces: only("body", "head", "neck", "back", "board-clamp"), parts: [KIT_BOARD, ...ids], highlight: ids, highlightPins: mine, ghost: true, anim: draw(mine), camera: "back" },
    });
  };
  if (amp)
    wired([AMP], "Wire the amplifier to the board", {
      before: ["Do this on the table, with the USB port towards you. Left and right below are as you see them then.", "Use five jumper wires. One end goes on the amplifier's pin with that name, the other on the board.", "Its other pins, such as SD and GAIN, stay empty."],
      after: ["Let the amplifier hang on its wires for now."],
      needs: [`${of(AMP).length} jumper wires`],
      warning: "VIN goes to 5V, and it is the only wire that does. 5V on any other pin can damage a part.",
    });
  wired([MIC], "Wire the microphone", { before: [HOLD, CLOSER, "Use the colours you wrote down."], warning: "VDD goes to 3V3, not to 5V." });
  wired([KIT_BUZZER], "Wire the buzzer", {});
  const cables = [...(screen ? [KIT_SCREEN] : []), ...(button ? [KIT_BUTTON] : [])];
  wired(cables, `Wire the ${listOf([...(screen ? ["screen"] : []), ...(button ? ["button"] : [])])}`, {
    before: [HOLD, CLOSER, ...(screen ? ["Look at your photo of the screen's labels: the wires leave its socket in that order. Follow each wire from there, not by its colour."] : [])],
    ...(button ? { after: ["The button's red wire stays free. Fold it back and tape its end, so it touches nothing."], needs: ["Tape"] } : {}),
    ...(screen ? { warning: "The screen's VCC goes to 3V3, not to 5V." } : {}),
  });

  if (amp)
    add({
      id: "amp",
      section: 7,
      title: "Connect the speaker",
      instructions: [
        "Unscrew the two terminals on the amplifier a few turns.",
        "Bare about 5 mm at the end of each speaker wire. Put one in each terminal and tighten it. Either wire may go in either terminal.",
        "Tug each wire: it should stay in.",
        "Slide the amplifier's edge into the two grooves on the back plate, its terminal towards the plate, until it stops.",
        "Put a small dab of glue where it went in.",
      ],
      needs: ["Wire stripper", "Small screwdriver", GLUE],
      warning: "The bare ends must not touch each other.",
      scene: { pieces: only("body", "back", "board-clamp"), parts: [KIT_BOARD, AMP, SPEAKER], highlight: [AMP], ghost: true, anim: [slide(AMP, [0, -14, 45])], camera: "back" },
    });

  add({
    id: "power-check",
    section: 8,
    title: "Check the wires and switch it on",
    instructions: [
      "Check that the USB cable is out. Then go through the wiring steps once more and touch each plug as you read its line.",
      amp ? "Look at pin 5V (right row, 2nd from the USB end): only the amplifier's VIN wire is on it." : "Look at pin 5V (right row, 2nd from the USB end): no wire is on it.",
      "Look for a loose screw near the board, and take it out.",
      "Keep the back plate behind the body. Plug the USB-C cable into the board, and its other end into your charger or your computer.",
      "If anything gets hot or smells, pull the cable out right away.",
      screen ? "The screen should light up within a few seconds. If it stays dark, unplug the cable and check the screen's wires." : "If the bot stays silent, unplug the cable and check the wires.",
      ...(buzzer ? ["You should hear two short beeps, or what you chose for its start. If you hear nothing, check the buzzer's two wires, with the cable unplugged."] : []),
      ...(screen ? ["If the picture is upside down, leave the screen as it is: once the bot is on Wi-Fi, its own page has a tick box that turns the picture."] : []),
    ],
    needs: ["USB-C data cable"],
    scene: { pieces: only("body", "head", "neck", "back", "board-clamp"), parts: "all", highlight: [KIT_BOARD], ghost: true, anim: [], camera: "back" },
  });

  add({
    id: "close",
    section: 9,
    title: "Close the back",
    instructions: ["Unplug the USB cable.", "Tuck the wires in above the board and slide the shelf in, until the back plate rests on the edge of the body. Push gently: if it stops, move the wire that is in the way.", "Fix it with four small screws. Don't overtighten."],
    needs: [screws(4), DRIVER],
    scene: { pieces, parts: "none", anim: [slide("back", [0, 60, 0])], camera: "back" },
  });

  add({
    id: "wifi",
    section: 10,
    title: "Connect to Wi-Fi",
    instructions: ["Plug the bot into your phone charger, with the same USB-C cable or another one that fits your charger.", ...wifi.instructions, ...(p.features.some((f) => f.id === "clock" && f.enabled) ? ["The clock sets itself from the internet, usually within a minute."] : [])],
    needs: ["USB-C data cable", getPart("charger-usbc-5v").name, ...wifi.needs],
    warning: "The robot's setup network has no password. While you set it up, someone nearby who listens in could read what you type.",
    action: "wifi",
    scene: { pieces, parts: screen ? [KIT_SCREEN] : "none", highlight: screen ? [KIT_SCREEN] : [], anim: [], camera: "front" },
  });

  add({
    id: "test",
    section: 11,
    title: "Test it",
    instructions: ["Leave the bot plugged into the charger.", "Go through the checks below. Where the answer is no, do what is listed under that check."],
    needs: [getPart("charger-usbc-5v").name],
    action: "test",
    scene: { pieces, parts: "none", nodDeg: 0, anim: [], camera: "iso" },
  });

  // Last, so it can name every tool the other steps ask for.
  const later = [...new Set(steps.flatMap(toolsFor))];
  const pinsOn = ([[AMP, "amplifier"], [MIC, "microphone"]] as const).filter(([id]) => has(id)).map(([, name]) => name);
  steps.unshift({
    id: "kit",
    section: 1,
    title: "Check your kit",
    instructions: [
      "Lay out every part and count them against the list. The body is printed in the next step.",
      ...(pinsOn.length ? [`Look at the ${listOf(pinsOn)}: the pins must already be soldered on. If they came loose in the bag, send them back for ones with pins, or have them soldered.`] : []),
      ...measureFirst(p.parts).map(measureLine),
    ],
    needs: [...new Set([...p.parts.map((x) => `${x.qty}× ${getPart(x.partId).name}`), ...(measureFirst(p.parts).length ? ["Calipers, or a ruler with millimetres"] : []), ...later])],
    scene: { pieces, parts: "all", exploded: 1, anim: [], camera: "iso" },
    buy: p.parts.map((x) => {
      const part = getPart(x.partId);
      return { partId: x.partId, name: part.name, links: buyLinks(part, p.region ?? "US") };
    }),
  });
  return steps;
}
