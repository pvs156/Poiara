import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export const metal = (color: string, roughness = 0.5, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
export const boxOf = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const softBox = (w: number, h: number, d: number, r = 4) => new RoundedBoxGeometry(w, h, d, 6, Math.min(r, w / 2, h / 2, d / 2));
export const rod = (r: number, h: number, r2 = r, sides = 48) => new THREE.CylinderGeometry(r, r2, h, sides);

export function meshOf(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, cast = true): THREE.Mesh {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = cast;
  o.receiveShadow = cast;
  return o;
}
export function groupOf(...kids: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.add(...kids);
  return g;
}
