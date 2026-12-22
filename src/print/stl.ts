/** Binary STL: 80 bytes of title, the triangle count, then 50 bytes a triangle. Pure. */

/** The triangles in a binary STL as x, y, z, … Empty for one with no triangles, or one cut short. */
export function readStl(bytes: Uint8Array): Float32Array {
  if (bytes.byteLength < 84) return new Float32Array(0);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(80, true);
  if (bytes.byteLength < 84 + count * 50) return new Float32Array(0);
  const out = new Float32Array(count * 9);
  for (let i = 0; i < count; i++) for (let k = 0; k < 9; k++) out[i * 9 + k] = view.getFloat32(84 + i * 50 + 12 + k * 4, true);
  return out;
}

/** Writes triangles as a binary STL. Each normal is worked out from its triangle, so a turned piece's are right. */
export function writeStl(positions: Float32Array, title: string): Uint8Array {
  const count = Math.floor(positions.length / 9);
  const bytes = new Uint8Array(84 + count * 50);
  // A title that starts with "solid" makes some slicers read the file as text.
  const text = `Poiara ${title}, millimetres`.slice(0, 80);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0x7f;
  const view = new DataView(bytes.buffer);
  view.setUint32(80, count, true);
  for (let i = 0; i < count; i++) {
    const p = i * 9, at = 84 + i * 50;
    const ux = positions[p + 3] - positions[p], uy = positions[p + 4] - positions[p + 1], uz = positions[p + 5] - positions[p + 2];
    const vx = positions[p + 6] - positions[p], vy = positions[p + 7] - positions[p + 1], vz = positions[p + 8] - positions[p + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const len = Math.hypot(n[0], n[1], n[2]) || 1;
    for (let k = 0; k < 3; k++) view.setFloat32(at + k * 4, n[k] / len, true);
    for (let k = 0; k < 9; k++) view.setFloat32(at + 12 + k * 4, positions[p + k], true);
  }
  return bytes;
}
