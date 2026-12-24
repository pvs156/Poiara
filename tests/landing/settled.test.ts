import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { signatureOf } from "@/landing/stage/settled";

function room() {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(0, 0, 100);
  const skin = new THREE.MeshStandardMaterial({ color: "#e5472b", map: new THREE.Texture() });
  const ink = new THREE.ShaderMaterial({ uniforms: { hi: { value: 0 }, ink: { value: new THREE.Color("#fff") } } });
  const body = new THREE.Mesh(new THREE.BoxGeometry(), skin);
  const lines = new THREE.Mesh(new THREE.BoxGeometry(), ink);
  const inner = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  const lamp = new THREE.DirectionalLight("#fff", 1);
  const hidden = new THREE.Group();
  hidden.visible = false;
  hidden.add(inner);
  scene.add(body, lines, lamp, hidden);
  return { scene, cam, skin, ink, body, lamp, hidden, inner, sign: (...more: number[]) => signatureOf(scene, cam, more) };
}

describe("whether the next picture would be the same as the last", () => {
  it("is the same while nothing changes", () => {
    const r = room();
    expect(r.sign(1)).toBe(r.sign(1));
  });
  it.each<[string, (r: ReturnType<typeof room>) => void]>([
    ["something moves", (r) => void (r.body.position.x = 0.05)],
    ["something turns", (r) => void (r.body.rotation.y = 0.002)],
    ["the camera moves", (r) => void (r.cam.position.z = 101)],
    ["the camera's crop changes", (r) => r.cam.setViewOffset(100, 100, 3, 0, 100, 100)],
    ["a colour changes", (r) => void r.skin.color.set("#e5482b")],
    ["it glows", (r) => void r.skin.emissive.setScalar(0.02)],
    ["it fades", (r) => void (r.skin.opacity = 0.9)],
    ["the picture on it changes", (r) => void (r.skin.map!.needsUpdate = true)],
    ["it gets another material", (r) => void (r.body.material = new THREE.MeshStandardMaterial({ color: "#e5472b" }))],
    ["it gets another shape", (r) => void (r.body.geometry = new THREE.BoxGeometry(2))],
    ["a shader's number changes", (r) => void (r.ink.uniforms.hi.value = 3)],
    ["a shader's colour changes", (r) => void (r.ink.uniforms.ink.value as THREE.Color).set("#000")],
    ["the light dims", (r) => void (r.lamp.intensity = 0.8)],
    ["the lamp stops casting shadows", (r) => void (r.lamp.castShadow = true)],
    ["the room's light changes", (r) => void (r.scene.environmentIntensity = 0.4)],
    ["something hidden shows", (r) => void (r.hidden.visible = true)],
  ])("differs when %s", (_, change) => {
    const r = room();
    const before = r.sign();
    change(r);
    expect(r.sign()).not.toBe(before);
  });
  it("differs with a number of the stage's own", () => {
    const r = room();
    expect(r.sign(1, 2)).not.toBe(r.sign(1, 3));
  });
  it("doesn't mind what is hidden", () => {
    const r = room();
    const before = r.sign();
    r.inner.position.x = 9;
    expect(r.sign()).toBe(before);
  });
});
