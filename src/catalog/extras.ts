/**
 * The tools and supplies the build guide asks for that are not in the parts list. Pure data. Owner: stream D1.
 * No prices: nobody has checked one, so each is unknown until the builder types what it costs them.
 * The guide's optional sandpaper is left out.
 */
import type { ProjectDoc } from "@/model/project";
import { isKit } from "@/geometry/kit/layout";
import { hasFrame, STYLES } from "@/geometry/styles";

type Design = Pick<ProjectDoc, "parts" | "shell">;
export type Extra = {
  /** Also the cost line's key, and what doc.costs.haveExtras holds. */
  id: string;
  name: string;
  /** What the builder uses it for. */
  why: string;
  /** Left out: every design needs it. */
  needed?: (doc: Design) => boolean;
};

const hasAny = (doc: Design, ids: string[]) => doc.parts.some((p) => ids.includes(p.partId));

/** A head without a servo: the guide's "Glue the head to the body" step. */
const headIsGlued = (doc: Design) => !isKit(doc.parts) && STYLES[doc.shell.styleId].nods && !hasAny(doc, ["servo-sg90"]);

export const EXTRAS: Extra[] = [
  { id: "screwdriver", name: "Small Phillips screwdriver", why: "For the small screws that hold the printed pieces together." },
  { id: "flush-cutters", name: "Flush cutters or pliers", why: "To clean up the printed pieces." },
  { id: "wire-stripper", name: "Wire stripper", why: "Bares the ends of two thin wires, which go into screw terminals.", needed: (doc) => hasAny(doc, ["usbc-power-in"]) || (isKit(doc.parts) && hasAny(doc, ["speaker-28mm"])) },
  { id: "glue-or-tape", name: "Hot glue or double-sided tape", why: "Holds the parts that have no screws.", needed: (doc) => !isKit(doc.parts) && (hasAny(doc, ["power-hub", "amp-max98357a", "buzzer-passive-12mm", "mic-inmp441"]) || headIsGlued(doc)) },
  { id: "hot-glue", name: "Hot glue gun with a glue stick", why: "A small dab keeps a part from working loose.", needed: (doc) => isKit(doc.parts) && (hasAny(doc, ["amp-max98357a", "buzzer-ps1240", "mic-inmp441"]) || hasFrame(doc.shell.params, doc.parts)) },
  { id: "file", name: "Small file or sandpaper", why: "Smooths what the supports leave behind.", needed: (doc) => isKit(doc.parts) },
  { id: "foam-tape", name: "Foam tape", why: "A small piece stops a thin screen from rattling under its clamp.", needed: (doc) => isKit(doc.parts) && !STYLES[doc.shell.styleId].nods && hasAny(doc, ["ips-2.4-ili9341"]) },
  { id: "tape", name: "Tape", why: "Covers the end of the button's red wire, which stays free.", needed: (doc) => hasAny(doc, ["button-adafruit-4431"]) },
  { id: "usb-data-cable", name: "USB-C data cable", why: "Installs the software from your computer. A charge-only cable does not work. Check that its other end fits your computer. See if it fits your charger too: if not, you need a second cable for that." },
  { id: "ruler", name: "Calipers, or a ruler with millimetres", why: "To measure your parts before you print.", needed: (doc) => isKit(doc.parts) },
  { id: "cable-ties", name: "Small cable ties", why: "Two of them hold the wires at the neck.", needed: (doc) => !isKit(doc.parts) && STYLES[doc.shell.styleId].nods },
];

export const extrasFor = (doc: Design): Extra[] => EXTRAS.filter((x) => !x.needed || x.needed(doc));
