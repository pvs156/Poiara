/** The 3D printer the bot stands in: a bed with a grid, a post, and an arm that carries the nozzle. Millimetres, Y up. */
import * as THREE from "three";
import { MARK } from "../mark";
import { meshOf, metal, rod, softBox } from "./shapes";

function bedPicture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1180;
  c.height = 1000;
  const g = c.getContext("2d")!;
  g.strokeStyle = "rgba(255,248,238,.17)";
  g.lineWidth = 2;
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  };
  for (let x = 40; x <= 1140; x += 50) line(x, 40, x, 960);
  for (let y = 50; y <= 950; y += 50) line(40, y, 1140, y);
  g.save();
  g.translate(76, 878);
  g.scale(0.56, 0.56);
  g.fillStyle = "#26282d";
  g.fillRect(-26, -24, 550, 148);
  g.strokeStyle = "#fff4e4";
  g.lineCap = g.lineJoin = "round";
  for (const [d, w] of MARK) {
    g.lineWidth = w;
    g.stroke(new Path2D(d));
  }
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

export type Printer = ReturnType<typeof buildPrinter>;
export function buildPrinter() {
  const trim = metal("#efe9df", 0.42);
  const dark = metal("#1d1f24", 0.5);
  const steel = metal("#c9ccd1", 0.28, 1);
  const root = new THREE.Group();
  const bed = new THREE.Group();
  const gantry = new THREE.Group();
  const arm = new THREE.Group();
  const tool = new THREE.Group();
  root.add(bed, gantry);

  const top = meshOf(new THREE.PlaneGeometry(248, 210), new THREE.MeshStandardMaterial({ map: bedPicture(), transparent: true, roughness: 0.7, depthWrite: false }), 0, 0.06, 0, false);
  top.rotation.x = -Math.PI / 2;
  top.receiveShadow = true;
  bed.add(meshOf(softBox(262, 7, 224, 3.4), metal("#26282d", 0.72), 0, -3.5, 0), top);

  const post = meshOf(softBox(30, 250, 34, 6), trim, 152, 118, -66);
  gantry.add(post, meshOf(softBox(58, 22, 74, 8), dark, 152, 4, -60), arm);
  const rail = meshOf(rod(4.2, 280, 4.2, 24), steel, 12, 44, -38);
  rail.rotation.z = Math.PI / 2;
  tool.add(
    meshOf(softBox(38, 46, 40, 8), trim, 0, 40, -16),
    meshOf(softBox(24, 24, 3, 1.4), dark, 0, 44, 4.6),
    meshOf(rod(7, 8, 5), dark, 0, 13, -16),
    meshOf(rod(4.2, 9, 0.9), metal("#d9a441", 0.35, 1), 0, 4.5, -16),
    meshOf(new THREE.SphereGeometry(1.7, 16, 12), new THREE.MeshBasicMaterial({ color: "#ffb36b" }), 0, 0.8, -16, false),
  );
  arm.add(meshOf(softBox(286, 24, 20, 6), trim, 14, 44, -56), rail, meshOf(softBox(44, 48, 46, 8), dark, 152, 44, -60), tool);
  return { root, bed, gantry, arm, tool, post };
}

/** The bot's USB cable, running off the desk to the right. */
export function usbCable(): THREE.Mesh {
  const at: [number, number, number][] = [[0, 14, -44], [6, 11, -68], [34, 3, -90], [96, 2, -102], [150, -4, -106], [260, -5, -88], [420, -5, -130], [700, -5, -100]];
  return meshOf(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(at.map((p) => new THREE.Vector3(...p))), 120, 2, 12), metal("#f3ece0", 0.55));
}
