/** The ten streams' pack contributors, in the fixed order a, b, c, d1, d2, e, f, g, h, i. Static imports only. */
import type { StreamId } from "@/model/v1/streams";
import type { PackContributor } from "./types";
import { pack as a } from "./a";
import { pack as b } from "./b";
import { pack as c } from "./c";
import { pack as d1 } from "./d1";
import { pack as d2 } from "./d2";
import { pack as e } from "./e";
import { pack as f } from "./f";
import { pack as g } from "./g";
import { pack as h } from "./h";
import { pack as i } from "./i";

export type StreamContributor = { stream: StreamId; pack: PackContributor };

export const CONTRIBUTORS: StreamContributor[] = [
  { stream: "a", pack: a },
  { stream: "b", pack: b },
  { stream: "c", pack: c },
  { stream: "d1", pack: d1 },
  { stream: "d2", pack: d2 },
  { stream: "e", pack: e },
  { stream: "f", pack: f },
  { stream: "g", pack: g },
  { stream: "h", pack: h },
  { stream: "i", pack: i },
];
