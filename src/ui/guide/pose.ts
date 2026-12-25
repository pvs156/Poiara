/** Puts the 3D stage where a step of the guide needs it: in the guide, and for the pictures of the build pack. */
import { STYLES } from "@/geometry/styles";
import type { Stage, View } from "@/landing/stage/stage";
import type { ProjectDoc } from "@/model/project";
import { showOf } from "../make/show";
import type { GuideLook } from "./look";

/** A time for the face to show that doesn't change while the picture is looked at. */
const SHOWN_MIN = 10 * 60 + 8;

function cameraFor(look: GuideLook, doc: ProjectDoc, near: boolean, room: number): Partial<View> {
  const { params, styleId } = doc.shell;
  const top = STYLES[styleId].topZ(params);
  const pivot = STYLES[styleId].pivotZ(params);
  const at: Record<GuideLook["view"], { dist: number; y: number; tilt: number; yaw: number }> = {
    side: { dist: 660, y: top * 0.5, tilt: 0.2, yaw: -1 },
    neck: look.hinge ? { dist: 370, y: pivot + 2, tilt: 0.16, yaw: -1.1 } : { dist: 440, y: pivot + 6, tilt: 0.12, yaw: -1.18 },
    whole: { dist: 780, y: top * 0.52, tilt: 0.14, yaw: -0.32 },
    back: { dist: 800, y: top * 0.5, tilt: 0.2, yaw: -2.5 },
    apart: { dist: 960, y: top * 0.5 + 34, tilt: 0.16, yaw: -0.5 },
    printer: { dist: 1180, y: 96, tilt: 0.2, yaw: -0.4 },
  };
  const v = at[look.view];
  return { night: 0, x: 0, oy: 0, tilt: v.tilt, yaw: v.yaw, y: v.y, dist: v.dist * (near ? 0.6 : 1) * Math.max(1, 0.95 / room) };
}

/** Everything of a step's picture but what moves: the camera, how far it is open, its parts. `room`: width by height. */
export function pose(stage: Stage, look: GuideLook, doc: ProjectDoc, { near = false, room, alive = false }: { near?: boolean; room: number; alive?: boolean }): Promise<void> {
  stage.view(cameraFor(look, doc, near, room));
  stage.open(look.inside ? 1 : 0);
  stage.explode(look.apart ? 1 : 0);
  stage.bed(look.printing);
  const { parts, lit, bare, hot, hinge, power } = look;
  return stage.set({ ...showOf(doc), button: parts.some((id) => id.startsWith("button-")), parts, lit, bare, hot, hinge, power, min: alive ? null : SHOWN_MIN }).catch(() => {});
}
