/**
 * Pictures for the build pack drawn from the assembly plan itself (src/geometry/kit/plan.ts): what is in already in its own
 * colour, the one in hand lifted off its place with an arrow to where it goes, and nothing that comes later. And one of each printed piece as it lies on the bed, for a print shop.
 */
import * as THREE from "three";
import type { BuiltPiece } from "@/geometry/build";
import { isKit, KIT_BOARD, KIT_BUTTON, KIT_BUZZER, KIT_SCREEN } from "@/geometry/kit/layout";
import { kitPlan } from "@/geometry/kit/plan";
import type { Vec3 } from "@/geometry/types";
import type { PieceName } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { orient, turnFor } from "@/print/orient";
import { handColour, looks } from "./planLooks";

const W = 960, H = 640;
const PART: Record<string, string> = { [KIT_BOARD]: "#1d4f91", [KIT_SCREEN]: "#2b5fa8", [KIT_BUTTON]: "#2c2f36", [KIT_BUZZER]: "#22252b" };
const FRAME = "#24272d", PLUG = "#c9ced4", OTHER = "#7b8794";

export function planPictures(doc: ProjectDoc, pieces: BuiltPiece[]): { steps: Record<string, string>; pieces: Record<string, string> } {
  const out = { steps: {} as Record<string, string>, pieces: {} as Record<string, string> };
  if (!isKit(doc.parts)) return out;
  let gl: THREE.WebGLRenderer | null = null;
  try {
    gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    gl.setSize(W, H, false);
    gl.setClearColor("#ffffff");
    gl.localClippingEnabled = true;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight("#ffffff", "#b9b4aa", 2.1));
    const sun = new THREE.DirectionalLight("#ffffff", 2);
    scene.add(sun, sun.target);
    const cam = new THREE.PerspectiveCamera(24, W / H, 5, 6000);
    const shown = new THREE.Group();
    scene.add(shown);
    const clear = () => {
      shown.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose?.();
      });
      shown.clear();
    };
    const solid = (tri: ArrayLike<number>, color: string, at: Vec3 = [0, 0, 0], see = 1) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(tri), 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.75, side: THREE.DoubleSide, transparent: see < 1, opacity: see, depthWrite: see === 1 }));
      m.position.set(...at);
      // Edges say more than shading on paper.
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(g, 32), new THREE.LineBasicMaterial({ color: "#1f1b16", transparent: true, opacity: 0.55 * see }));
      e.position.copy(m.position);
      shown.add(m, e);
    };
    /** `from`: the way to the eye. `up`: what is up in the picture. */
    const shoot = (from: Vec3, up: Vec3): string => {
      const box = new THREE.Box3().setFromObject(shown);
      const mid = box.getCenter(new THREE.Vector3());
      const eye = new THREE.Vector3(...from).normalize();
      cam.up.set(...up);
      cam.position.copy(mid).add(eye);
      cam.lookAt(mid);
      cam.updateMatrixWorld();
      // As near as every corner of the box allows.
      const tan = Math.tan(((cam.fov / 2) * Math.PI) / 180) * 0.92;
      let dist = 0;
      const inv = cam.matrixWorld.clone().setPosition(0, 0, 0).invert();
      for (let i = 0; i < 8; i++) {
        const c = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(mid).applyMatrix4(inv);
        dist = Math.max(dist, c.z + Math.abs(c.y) / tan, c.z + Math.abs(c.x) / (tan * cam.aspect));
      }
      cam.position.copy(mid).addScaledVector(eye, dist);
      sun.position.copy(cam.position).add(new THREE.Vector3(120, -60, 260));
      sun.target.position.copy(mid);
      gl!.render(scene, cam);
      return gl!.domElement.toDataURL("image/jpeg", 0.9);
    };

    const body = doc.shell.params.color;
    const colourOf = (id: string, kind: string) => (kind === "piece" ? (id === "frame" ? FRAME : body) : kind === "plug" ? PLUG : (PART[id] ?? OTHER));
    for (const p of pieces) {
      clear();
      solid(orient(p.mesh.positions, turnFor(doc.shell.styleId, p.name, true)).positions, colourOf(p.name, "piece"));
      out.pieces[p.name] = shoot([0.7, -1, 0.8], [0, 0, 1]);
    }
    const plan = kitPlan(doc, Object.fromEntries(pieces.map((p) => [p.name, p.mesh.positions])) as Partial<Record<PieceName, ArrayLike<number>>>);
    const things = new Map(plan.things.map((t) => [t.id, t]));
    const frame = pieces.find((p) => p.name === "frame");
    for (const look of looks(plan, doc.shell.styleId === "pod")) {
      clear();
      for (const { id, off, hand } of look.things) for (const shell of things.get(id)!.shells) solid(shell, hand ? handColour(body) : colourOf(id, things.get(id)!.kind), off, look.through.includes(id) ? 0.22 : 1);
      if (frame && look.things.some((t) => t.id === (doc.shell.styleId === "pod" ? "body" : "head"))) solid(frame.mesh.positions, FRAME);
      for (const { at, dir, length } of look.arrows) shown.add(new THREE.ArrowHelper(new THREE.Vector3(...dir), new THREE.Vector3(...at), length, "#c22a12", Math.min(16, length / 2), 9));
      out.steps[look.step] = shoot(look.from, look.up);
    }
    clear();
  } catch {
    // no 3D graphics here: the guide keeps its other pictures
  } finally {
    gl?.dispose();
    gl?.forceContextLoss();
  }
  return out;
}
