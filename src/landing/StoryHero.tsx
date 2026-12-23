"use client";
import Link from "next/link";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { STYLES, screenWindow } from "@/geometry/styles";
import { placementsFor } from "@/geometry/fit";
import { STYLE_IDS, type StyleId, type PartId } from "@/model/ids";
import { getPart } from "@/catalog/parts";
import { buildGuide } from "@/guide/steps";
import { PartModel, Wire } from "@/ui/parts3d";
import { wireEnds } from "@/ui/wireEnds";
import { HANDS_ON, NO_SOLDER_VERIFIED } from "./claims";
import { BODY_FIGURES, printText } from "./figures";
import { startHref } from "./links";
import { ResumeLink } from "./ResumeLink";
import { decodeF32, HERO_PARAMS, heroProject, type LandingMesh, type HeroPieceName } from "./meshData";
import { makeFaceTexture } from "./faceTexture";
import { CHAPTERS, storyState, restScroll, factsFor, wordOf, bodyOf, type FactData } from "./story";

/** Mutable state shared by the scroll/pointer handlers and the render loop (never React state: it changes every frame). */
type Live = {
  /** Raw scroll progress through the story, 0..1. */
  p: number;
  reduced: boolean;
  visible: boolean;
  start: number;
  frames: number;
  /** Yaw added by dragging, with inertia. */
  dragYaw: number;
  vel: number;
  drag: null | { x: number; yaw: number; lx: number; lt: number };
  nodAt: number;
  nods: number;
  introNodded: boolean;
  typedShown: number;
};

const NOD_MS = 1400;
const WAKE_AT = 1.0;
function startNod(L: Live, now: number) {
  if (L.reduced || now - L.nodAt < 500) return;
  L.nodAt = now;
  L.nods += 1;
}

const TAGGED: PartId[] = ["esp32s3-devkitc1", "ips-2.4-st7789", "servo-sg90", "buzzer-passive-12mm", "button-tact-12mm"];
const tagName = (id: PartId) =>
  ({ "esp32s3-devkitc1": "ESP32-S3 board", "ips-2.4-st7789": '2.4" colour screen', "servo-sg90": "SG90 servo", "buzzer-passive-12mm": "Buzzer", "button-tact-12mm": "Button" })[id as string] ??
  getPart(id).name;

/** Where each shell piece flies when the bot comes apart (model mm, Z up, front −Y). */
// Kept low and spread sideways so the pieces stay below the big word.
const PIECE_OUT: Record<HeroPieceName, [number, number, number]> = { frame: [0, -40, 52], body: [0, 0, 0], neck: [0, 0, 26], head: [0, -10, 52], back: [120, 70, 0] };
/** Where each part floats to, relative to its mount. */
const PART_OUT: Partial<Record<PartId, [number, number, number]>> = {
  "esp32s3-devkitc1": [-120, -90, 10],
  "servo-sg90": [120, -70, 20],
  "buzzer-passive-12mm": [-150, -40, 40],
  "button-tact-12mm": [150, -30, 50],
  "ips-2.4-st7789": [0, -110, 30],
};
const centreOf = (p: { box: { min: number[]; max: number[] } }): [number, number, number] => [
  (p.box.min[0] + p.box.max[0]) / 2,
  (p.box.min[1] + p.box.max[1]) / 2,
  (p.box.min[2] + p.box.max[2]) / 2,
];

/** A rounded rectangle in the XY plane with UVs spanning 0..1, so a texture fills it. */
function roundedRect(w: number, h: number, r: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r);
  shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ShapeGeometry(shape, 8);
  const pos = g.getAttribute("position");
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - x) / w;
    uv[i * 2 + 1] = (pos.getY(i) - y) / h;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

/**
 * The landing bot's face plate: a larger screen on the front of the head, so the face reads from across the room.
 * Sized to the 2.4" panel's visible area (from the geometry's screen window), placed just in front of the head's front face (model space: front is −Y).
 */
function facePlate(head: THREE.BufferGeometry, win: { w: number; h: number }, displayZ?: number) {
  head.computeBoundingBox();
  const b = head.boundingBox!;
  const { w, h } = win;
  // Centre on the real display where there is one (the Retro TV's antennas would pull a bounding-box centre up).
  const cz = displayZ ?? (b.min.z + b.max.z) / 2;
  return {
    w,
    h,
    at: [(b.min.x + b.max.x) / 2, b.min.y - 0.4, cz] as [number, number, number],
    bezel: roundedRect(w + 4, h + 4, 6),
    screen: roundedRect(w, h, 4.5),
  };
}

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function useGeometries(mesh: LandingMesh | null) {
  const geos = useMemo(() => {
    if (!mesh) return null;
    const out: Partial<Record<HeroPieceName, THREE.BufferGeometry>> = {};
    for (const [n, piece] of Object.entries(mesh.pieces) as [HeroPieceName, { positions: string; normals: string }][]) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(decodeF32(piece.positions), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(decodeF32(piece.normals), 3));
      out[n] = g;
    }
    return out;
  }, [mesh]);
  useEffect(() => () => void (geos && Object.values(geos).forEach((g) => g?.dispose())), [geos]);
  return geos;
}

type SceneProps = {
  mesh: LandingMesh | null;
  styleId: StyleId;
  failed: boolean;
  live: MutableRefObject<Live>;
  root: MutableRefObject<HTMLElement | null>;
  tags: MutableRefObject<(HTMLDivElement | null)[]>;
  code: MutableRefObject<HTMLPreElement | null>;
};

const Scene = memo(function Scene({ mesh, styleId, failed, live, root, tags, code }: SceneProps) {
  const { gl, scene, camera } = useThree();
  const geos = useGeometries(mesh);
  const face = useMemo(() => makeFaceTexture(), []);
  const rig = useRef<THREE.Group>(null);
  const pivot = useRef<THREE.Group>(null);
  const wireGroup = useRef<THREE.Group>(null);
  const pieceRefs = useRef<Partial<Record<HeroPieceName, THREE.Mesh>>>({});
  const partRefs = useRef<Map<PartId, THREE.Group>>(new Map());
  const anchorRefs = useRef<Map<PartId, THREE.Object3D>>(new Map());
  const shellMat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: "#e9603f", roughness: 0.5, clearcoat: 0.15, sheen: 0.3, transparent: true, opacity: 0 }), []);
  const fade = useRef(0);
  // The face plate: a bigger screen on the front of the head (landing only), sized to the head and moving with it.
  const plateMats = useMemo(
    () => ({
      // A lit screen: shown as drawn, not shaded or tone-mapped, so the mint eyes and cheeks keep their colour.
      screen: new THREE.MeshBasicMaterial({ map: face.texture, toneMapped: false, transparent: true }),
      bezel: new THREE.MeshPhysicalMaterial({ color: 0x15181a, roughness: 0.3, clearcoat: 0.6, transparent: true }),
    }),
    [face],
  );

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04).texture;
    scene.environment = env;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
      room.dispose();
      shellMat.dispose();
      face.texture.dispose();
    };
  }, [gl, scene, shellMat, face, plateMats]);
  useEffect(() => {
    fade.current = 0;
  }, [mesh]);

  const fallback = useMemo(() => {
    const proj = heroProject(styleId);
    return { placements: placementsFor(proj), pins: proj.pins, pivotZ: STYLES[styleId].pivotZ(proj.shell.params) };
  }, [styleId]);
  const placements = mesh?.placements ?? fallback.placements;
  const pivotZ = mesh?.pivotZ ?? fallback.pivotZ;
  const headParts = useMemo(() => new Set(placements.filter((p) => p.piece === "head").map((p) => p.partId)), [placements]);
  const wires = useMemo(() => wireEnds(mesh?.pins ?? fallback.pins, placements), [mesh, fallback, placements]);
  const firmware = mesh?.firmware ?? "";
  const displayZ = useMemo(() => {
    const d = placements.find((p) => getPart(p.partId).category === "display");
    return d ? (d.box.min[2] + d.box.max[2]) / 2 : undefined;
  }, [placements]);
  // Only a head gets the big face plate; the Pod shows its real screen through its window.
  const win = useMemo(() => screenWindow(mesh?.styleId ?? styleId, mesh?.params ?? HERO_PARAMS, getPart("ips-2.4-st7789")), [mesh, styleId]);
  const plate = useMemo(() => (geos?.head ? facePlate(geos.head, win, displayZ) : null), [geos, win, displayZ]);
  const nods = STYLES[mesh?.styleId ?? styleId].nods;
  const seenNods = useRef(0);
  useEffect(() => () => void (plate && (plate.screen.dispose(), plate.bezel.dispose())), [plate]);
  useEffect(() => {
    live.current.typedShown = -1;
  }, [firmware, live]);

  useFrame((_, delta) => {
    const L = live.current;
    if (!L.visible) return;
    const now = performance.now();
    const el = root.current;
    const canvas = gl.domElement.getBoundingClientRect();
    const W = canvas.width;
    const H = canvas.height;
    const phone = matchMedia("(max-width: 899px)").matches; // same breakpoint as the CSS
    const s = storyState(L.p, L.reduced);
    const cam = camera as THREE.PerspectiveCamera;

    // Camera: pulled back for the whole bot, closer for wiring and code. Phones frame the bot higher and smaller.
    const z = s.zoom;
    if (phone) {
      cam.position.set(0, 230 - 60 * z, 1350 - 560 * z + 200 * s.apart);
      cam.lookAt(0, 20 + 30 * z, 0);
    } else {
      // Pull back a little while the bot is apart, so every piece fits under the word.
      cam.position.set(0, 190 - 60 * z, 820 - 340 * z + 160 * s.apart);
      cam.lookAt(0, 122 - 40 * z + 8 * s.apart, 0);
    }
    // Desktop: the bot sits a little right of centre, clear of the headline.
    cam.aspect = W / Math.max(1, H);
    if (phone) cam.clearViewOffset();
    else cam.setViewOffset(W, H, -0.06 * W, 0, W, H);
    cam.updateProjectionMatrix();

    // Turn: follows the scroll, plus whatever the visitor drags in. Nothing turns on its own.
    if (!L.drag) {
      L.dragYaw += L.vel;
      L.vel *= 0.92;
      if (Math.abs(L.vel) < 1e-4) L.vel = 0;
    }
    const yaw = -0.55 + s.p * 1.1 + L.dragYaw;
    if (rig.current) rig.current.rotation.y = yaw;

    // Shell pieces and parts.
    for (const n of Object.keys(PIECE_OUT) as HeroPieceName[]) {
      const m = pieceRefs.current[n];
      if (!m) continue;
      const o = PIECE_OUT[n];
      m.position.set(o[0] * s.apart, o[1] * s.apart, o[2] * s.apart);
    }
    fade.current = Math.min(1, fade.current + delta / 0.3);
    shellMat.opacity = fade.current * (1 - 0.9 * s.ghost);
    shellMat.depthWrite = shellMat.opacity > 0.5;
    for (const [id, g] of partRefs.current) {
      const o = PART_OUT[id] ?? [0, 0, 0];
      g.position.set(o[0] * s.out, o[1] * s.out, o[2] * s.out);
    }
    if (wireGroup.current) {
      wireGroup.current.visible = s.wired > 0.02;
      wireGroup.current.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.isMesh && m.geometry instanceof THREE.TubeGeometry) {
          const mat = m.material as THREE.MeshPhysicalMaterial;
          mat.transparent = s.wired < 1;
          mat.opacity = s.wired;
        }
      });
    }

    // Face: asleep until the intro wakes it, then awake. Nods: one on load, one on request, one when the build lands.
    const t = (now - L.start) / 1000;
    if (!L.introNodded && t > WAKE_AT + 0.1) {
      L.introNodded = true;
      startNod(L, now);
    }
    const n = (now - L.nodAt) / 1000;
    const len = NOD_MS / 1000;
    const asked = n >= 0 && n < len ? Math.sin(n * 9) * 0.16 * (1 - n / len) : 0;
    const landed = s.nod > 0 && s.nod < 1 ? Math.sin(s.nod * Math.PI * 3) * 0.18 * (1 - s.nod) : 0;
    // A body without a neck keeps still and smiles instead.
    if (pivot.current) pivot.current.rotation.x = nods ? asked + landed : 0;
    if (el && L.nods !== seenNods.current) {
      seenNods.current = L.nods;
      el.dataset.gesture = nods ? "nod" : "smile";
    }
    const asleep = !L.reduced && t < WAKE_AT;
    const period = L.reduced ? 8 : 4.2;
    const d = new Date();
    // Now and then the eyes glance left, then right (screen animation, like the blink; none with reduced motion).
    const g = t % 7;
    const look = L.reduced || asleep ? 0 : g > 3 && g < 4.1 ? -0.8 : g > 4.1 && g < 5 ? 0.8 : 0;
    face.draw({
      open: asleep || t % period > period - 0.15 ? 0.1 : 1,
      look,
      happy: asked !== 0 || landed !== 0 ? 1 : 0,
      time: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
    });
    // The plate leaves faster than the shell, so a see-through bot shows only its real display.
    plateMats.screen.opacity = plateMats.bezel.opacity = Math.max(0, shellMat.opacity * 2 - 1);
    plateMats.screen.visible = plateMats.bezel.visible = plateMats.screen.opacity > 0.01;

    // Code panel types out with the scroll (written to the DOM directly, not through React).
    const typed = Math.round(s.typed * 120) / 120;
    if (code.current && typed !== L.typedShown) {
      L.typedShown = typed;
      code.current.textContent = firmware.slice(0, Math.floor(firmware.length * typed));
    }

    gl.render(scene, cam);
    L.frames += 1;

    // Part tags: beside each part while the parts are out.
    const v = new THREE.Vector3();
    const stage = el?.querySelector(".story-stage")?.getBoundingClientRect() ?? canvas;
    TAGGED.forEach((id, i) => {
      const tag = tags.current[i];
      const a = anchorRefs.current.get(id);
      if (!tag) return;
      if (!a || s.out < 0.05) {
        tag.style.opacity = "0";
        return;
      }
      a.getWorldPosition(v);
      v.project(cam);
      tag.style.left = `${(v.x * 0.5 + 0.5) * W + canvas.left - stage.left + 22}px`;
      tag.style.top = `${(-v.y * 0.5 + 0.5) * H + canvas.top - stage.top}px`;
      tag.style.opacity = String(s.out);
    });

    if (el) {
      el.dataset.frames = String(L.frames);
      el.dataset.yaw = yaw.toFixed(3);
      el.dataset.nods = String(L.nods);
      el.dataset.parts = String(partRefs.current.size);
      el.dataset.shell = geos ? "ready" : failed ? "missing" : "loading";
      if ((geos || failed) && W > 0) el.dataset.ready = "true";
      // The face plate on a head; on the Pod the real window is the screen. Either way, the panel's visible area.
      el.dataset.screenW = (plate ?? win).w.toFixed(1);
      el.dataset.screenH = (plate ?? win).h.toFixed(1);
    }
  }, 1);

  const reg = (id: PartId) => (g: THREE.Group | null) => {
    if (g) partRefs.current.set(id, g);
    else partRefs.current.delete(id);
  };
  const anchor = (id: PartId) => (o: THREE.Object3D | null) => {
    if (o) anchorRefs.current.set(id, o);
    else anchorRefs.current.delete(id);
  };
  const piece = (n: HeroPieceName) => (m: THREE.Mesh | null) => {
    if (m) pieceRefs.current[n] = m;
    else delete pieceRefs.current[n];
  };
  const part = (p: (typeof placements)[number], withFace: boolean) => (
    <group key={p.partId} ref={reg(p.partId)}>
      <PartModel placement={p} faceTexture={withFace ? face.texture : undefined} />
      <group ref={anchor(p.partId)} position={centreOf(p)} />
    </group>
  );

  return (
    <>
      <directionalLight position={[-300, 700, 600]} intensity={2.3} color={0xfff4e6} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-260} shadow-camera-right={260} shadow-camera-top={300} shadow-camera-bottom={-150} />
      <directionalLight position={[500, 300, -400]} intensity={0.9} color={0xffe2cf} />
      <hemisphereLight args={[0xfff6ec, 0xd9b9a0, 0.6]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[4000, 4000]} />
        <shadowMaterial opacity={0.18} />
      </mesh>
      <group ref={rig}>
        {/* model space: millimetres, Z up, front is −Y */}
        <group rotation={[-Math.PI / 2, 0, 0]}>
          {geos && (["body", "back"] as HeroPieceName[]).filter((n) => geos[n]).map((n) => <mesh key={n} ref={piece(n)} geometry={geos[n]} material={shellMat} castShadow receiveShadow />)}
          {placements.filter((p) => TAGGED.includes(p.partId) && !headParts.has(p.partId)).map((p) => part(p, getPart(p.partId).category === "display"))}
          <group ref={wireGroup}>
            {wires.map((w) => (
              <Wire key={w.key} from={w.from} to={w.to} color={w.color} />
            ))}
          </group>
          <group position={[0, 0, pivotZ]}>
            <group ref={pivot}>
              <group position={[0, 0, -pivotZ]}>
                {geos &&
                  (["neck", "head"] as HeroPieceName[]).filter((n) => geos[n]).map((n) => (
                    <mesh key={n} ref={piece(n)} geometry={geos[n]} material={shellMat} castShadow receiveShadow>
                      {n === "head" && plate && (
                        <group position={plate.at} rotation={[Math.PI / 2, 0, 0]}>
                          <mesh geometry={plate.bezel} material={plateMats.bezel} />
                          <mesh geometry={plate.screen} material={plateMats.screen} position={[0, 0, 0.3]} />
                        </group>
                      )}
                    </mesh>
                  ))}
                {placements.filter((p) => TAGGED.includes(p.partId) && headParts.has(p.partId)).map((p) => part(p, getPart(p.partId).category === "display"))}
              </group>
            </group>
          </group>
        </group>
      </group>
    </>
  );
});

export function StoryHero() {
  const rootRef = useRef<HTMLElement | null>(null);
  const tags = useRef<(HTMLDivElement | null)[]>([]);
  const code = useRef<HTMLPreElement | null>(null);
  const live = useRef<Live>({ p: 0, reduced: false, visible: true, start: 0, frames: 0, dragYaw: 0, vel: 0, drag: null, nodAt: -1e9, nods: 0, introNodded: false, typedShown: -1 });
  const [chapter, setChapter] = useState(0);
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [styleId, setStyleId] = useState<StyleId>("rounded-cube");
  const [mesh, setMesh] = useState<LandingMesh | null>(null);
  const [failed, setFailed] = useState(false);
  const cache = useRef<Partial<Record<StyleId, LandingMesh>>>({});
  const wanted = useRef<StyleId>("rounded-cube");

  useEffect(() => {
    live.current.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    live.current.start = performance.now();
    setWebgl(webglAvailable());
  }, []);

  // Scroll progress → ref (every event) and chapter → React state (only when it changes).
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      const span = Math.max(1, r.height - innerHeight);
      const p = Math.min(1, Math.max(0, -r.top / span));
      live.current.p = p;
      const s = storyState(p, live.current.reduced);
      el.dataset.p = s.p.toFixed(4);
      el.dataset.chapter = String(s.chapter);
      setChapter((c) => (c === s.chapter ? c : s.chapter));
    };
    update();
    addEventListener("scroll", update, { passive: true });
    addEventListener("resize", update);
    return () => {
      removeEventListener("scroll", update);
      removeEventListener("resize", update);
    };
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => {
      live.current.visible = e.isIntersecting;
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    wanted.current = styleId;
    setFailed(false);
    const have = cache.current[styleId];
    if (have) {
      setMesh(have);
      return;
    }
    let cancelled = false;
    fetch(`/landing/${styleId}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<LandingMesh>) : Promise.reject(new Error(String(r.status)))))
      .then((m) => {
        cache.current[styleId] = m;
        if (!cancelled && wanted.current === styleId) setMesh(m);
      })
      .catch(() => {
        if (!cancelled && wanted.current === styleId) {
          setMesh(null);
          setFailed(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [styleId]);

  const shownStyle = mesh?.styleId ?? styleId;
  const facts: FactData = useMemo(() => {
    const proj = heroProject(shownStyle);
    const placements = mesh?.placements ?? placementsFor(proj);
    const params = mesh?.params ?? proj.shell.params;
    // Size from the real shell when we have it (the Retro TV's antennas add height); else from the style's piece boxes.
    let size: [number, number, number];
    if (mesh) {
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      for (const piece of Object.values(mesh.pieces)) {
        if (!piece) continue;
        const f = decodeF32(piece.positions);
        for (let i = 0; i < f.length; i++) {
          const k = i % 3;
          if (f[i] < lo[k]) lo[k] = f[i];
          if (f[i] > hi[k]) hi[k] = f[i];
        }
      }
      size = [Math.round(hi[0] - lo[0]), Math.round(hi[1] - lo[1]), Math.round(hi[2])];
    } else {
      const boxes = Object.values(STYLES[shownStyle].pieceBoxes(params)).filter((b) => b !== undefined);
      size = [
        Math.round(Math.max(...boxes.map((b) => b.max[0])) - Math.min(...boxes.map((b) => b.min[0]))),
        Math.round(Math.max(...boxes.map((b) => b.max[1])) - Math.min(...boxes.map((b) => b.min[1]))),
        Math.round(Math.max(...boxes.map((b) => b.max[2]))),
      ];
    }
    return {
      styleName: STYLES[shownStyle].name,
      size,
      // The body's print pieces, with the hinge pin only when there's a servo (as the guide and the build pack count them).
      pieces: STYLES[shownStyle].pieces.filter((n) => n !== "pin" || proj.parts.some((x) => x.partId === "servo-sg90")).length,
      parts: TAGGED.filter((id) => proj.parts.some((x) => x.partId === id)).length,
      wires: wireEnds(mesh?.pins ?? proj.pins, placements).length,
      solder: NO_SOLDER_VERIFIED ? "None" : "Flagged on your parts list",
      lines: mesh ? mesh.firmware.split("\n").length : 0,
      guideSteps: buildGuide(proj).length,
      bed: `${BODY_FIGURES[shownStyle].side} × ${BODY_FIGURES[shownStyle].side} mm`,
      printTime: printText(BODY_FIGURES[shownStyle]),
      handsOn: HANDS_ON,
    };
  }, [mesh, shownStyle]);

  const goTo = (i: number) => {
    const el = rootRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + scrollY;
    scrollTo({ top: top + restScroll(i, el.offsetHeight, innerHeight), behavior: live.current.reduced ? "auto" : "smooth" });
  };

  // Drag to turn the bot.
  const down = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return; // touch scrolls the page
    const L = live.current;
    L.drag = { x: e.clientX, yaw: L.dragYaw, lx: e.clientX, lt: performance.now() };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const L = live.current;
    if (!L.drag) return;
    const now = performance.now();
    L.dragYaw = L.drag.yaw + (e.clientX - L.drag.x) * 0.0085;
    L.vel = (((e.clientX - L.drag.lx) * 0.0085) / Math.max(1, now - L.drag.lt)) * 16;
    L.drag.lx = e.clientX;
    L.drag.lt = now;
  };
  const up = () => {
    live.current.drag = null;
  };
  const nodNow = () => startNod(live.current, performance.now());

  const ch = CHAPTERS[chapter];
  const nods = STYLES[styleId].nods;
  const cta = (
    <Link
      href={startHref(styleId)}
      data-cta
      className="story-cta"
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse" && matchMedia("(hover: hover) and (pointer: fine)").matches) nodNow();
      }}
      onFocus={nodNow}
    >
      Start this {STYLES[styleId].name}
    </Link>
  );
  const factRows = factsFor(ch.id, facts).map(([k, v]) => (k === "Lines of code" && v === "0" ? null : [k, v])).filter(Boolean) as [string, string][];

  return (
    <section id="story" ref={rootRef} data-hero className="story" data-style={shownStyle} data-chapter="0">
      <div className="story-stage">
        <div className={`story-word${chapter === 2 || chapter === 3 ? " quiet" : ""}`} aria-hidden key={wordOf(ch, nods)}>
          {wordOf(ch, nods)}
        </div>
        <div className="story-sentence" aria-hidden>
          “a robot that tells the time and {nods ? "nods" : "smiles"} at me”
        </div>

        <div className="story-canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {webgl === false ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="story-fallback" src="/landing/story-fallback.png" alt="A Poiara desk bot: a coral cube body with a screen face" />
          ) : webgl ? (
            <Canvas shadows dpr={[1, 2]} gl={{ antialias: true, alpha: true }} camera={{ fov: 24, near: 10, far: 8000, position: [0, 190, 820] }} aria-label="3D model of a Poiara desk bot" onCreated={({ gl }) => { gl.setClearColor(0x000000, 0); gl.toneMapping = THREE.ACESFilmicToneMapping; }}>
              <Scene mesh={mesh} styleId={styleId} failed={failed} live={live} root={rootRef} tags={tags} code={code} />
            </Canvas>
          ) : null}
        </div>
        {TAGGED.map((id, i) => (
          <div key={id} className="story-tag" aria-hidden ref={(el) => void (tags.current[i] = el)}>
            {tagName(id)}
          </div>
        ))}

        <nav className="story-nav">
          <span className="story-brand">Poiara</span>
          <span className="story-links">
            <a href="#story">How it works</a>
            <a href="#makes">Makes</a>
            <a href="https://github.com/pvs156/Poiara">GitHub</a>
          </span>
        </nav>

        <div className={`story-hero${chapter === 0 ? "" : " away"}`}>
            <h1>
              Print something
              <br />
              that <em>does</em> something.
            </h1>
            <p>Tell us what it should do. We work out the parts, the wiring and the code. You print it and put it together.</p>
            <div className="story-actions" inert={chapter !== 0}>
              {cta}
              <ResumeLink />
              <div className="story-bodies" role="group" aria-label="Body">
                <span>Body</span>
                {STYLE_IDS.map((id) => (
                  <button key={id} className={styleId === id ? "on" : ""} aria-pressed={styleId === id} onClick={() => setStyleId(id)}>
                    {STYLES[id].name}
                  </button>
                ))}
              </div>
              <p className="story-starts">Starts a new project in this body. You say what it should do.</p>
            </div>
            <div className="story-hint" aria-hidden>
              Scroll to take it apart · drag to turn it
            </div>
        </div>
        {chapter !== 0 && (
          <div className="story-caption" key={ch.n}>
            <div className="story-num" aria-hidden>
              {ch.n}
            </div>
            <h2 aria-hidden>{ch.title}</h2>
            <p aria-hidden>{bodyOf(ch, nods)}</p>
            {ch.id === "build" && cta}
          </div>
        )}

        {factRows.length > 0 && (
          <dl className="story-facts" key={`f-${ch.n}`}>
            {factRows.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        )}

        <pre className="story-code" ref={code} aria-hidden hidden={chapter !== 3 || !mesh} />

        <div className="story-rail">
          {CHAPTERS.slice(1).map((c, i) => (
            <button key={c.n} type="button" aria-current={chapter === i + 1 ? "step" : undefined} onClick={() => goTo(i + 1)}>
              {c.n} {c.word.charAt(0) + c.word.slice(1).toLowerCase()}
            </button>
          ))}
        </div>

        <ol className="sr-only">
          {CHAPTERS.slice(1).map((c) => (
            <li key={c.n}>
              <h2>{c.title}</h2>
              <p>{bodyOf(c, nods)}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

