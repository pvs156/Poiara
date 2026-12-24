import * as THREE from "three";

/** Steps finer than the eye sees: 0.001 mm, or 0.001 of a colour. */
const FINE = 1000;

/** One number for everything the next picture depends on. While it stays the same, drawing again would give the same picture. */
export function signatureOf(scene: THREE.Scene, cam: THREE.PerspectiveCamera, more: number[] = []): number {
  // Two 32-bit hashes make one 53-bit number: a clash would only leave out one picture.
  let a = 0x811c9dc5;
  let b = 0x1505;
  const put = (v: number) => {
    const n = Math.round(v * FINE);
    a = Math.imul(a ^ n, 0x01000193);
    b = (Math.imul(b, 33) + n) | 0;
  };
  const colour = (c: THREE.Color) => {
    put(c.r);
    put(c.g);
    put(c.b);
  };
  const material = (m: THREE.Material) => {
    put(m.id);
    put(m.version);
    put(m.opacity);
    const s = m as Partial<THREE.MeshStandardMaterial & THREE.ShaderMaterial>;
    if (s.color) colour(s.color);
    if (s.emissive) colour(s.emissive);
    if (s.emissiveIntensity !== undefined) put(s.emissiveIntensity);
    if (s.map) put(s.map.version);
    if (s.uniforms)
      for (const u of Object.values(s.uniforms)) {
        if (typeof u.value === "number") put(u.value);
        else if (u.value instanceof THREE.Color) colour(u.value);
      }
  };
  scene.updateMatrixWorld();
  cam.updateMatrixWorld();
  more.forEach(put);
  cam.matrixWorld.elements.forEach(put);
  cam.projectionMatrix.elements.forEach(put);
  put(scene.environmentIntensity);
  scene.traverseVisible((o) => {
    put(o.id);
    o.matrixWorld.elements.forEach(put);
    if (o instanceof THREE.Light) {
      put(o.intensity);
      put(o.castShadow ? 1 : 0);
      colour(o.color);
    }
    if (!(o instanceof THREE.Mesh || o instanceof THREE.Line)) return;
    put(o.castShadow ? 1 : 0);
    const g = o.geometry as THREE.BufferGeometry;
    put(g.id);
    put((g.getAttribute("position") as THREE.BufferAttribute | undefined)?.version ?? 0);
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) material(m as THREE.Material);
  });
  return (a >>> 0) * 0x200000 + ((b >>> 0) & 0x1fffff);
}
