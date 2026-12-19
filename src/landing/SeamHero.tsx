"use client";
import Link from "next/link";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { STYLES } from "@/geometry/styles";
import { STYLE_IDS, type StyleId, type PartId } from "@/model/ids";
import { getPart } from "@/catalog/parts";
import { startFresh } from "@/ui/state";
import { PartModel, Wire } from "@/ui/parts3d";
import { wireEnds } from "@/ui/wireEnds";
import { decodeF32, HERO_PIECES, HERO_PARAMS, heroProject, type LandingMesh, type HeroPieceName } from "./meshData";
import { makeFaceTexture } from "./faceTexture";

/** Mutable interaction state shared by the DOM handlers and the render loop (never React state: it changes every frame). */
type Live = {
  seamX: number;
  seamTouched: boolean;
  seamDrag: boolean;
  yaw: number;
  pitch: number;
  vel: number;
  drag: null | { x: number; y: number; yaw: number; pitch: number; lx: number; lt: number };
  lastTouch: number;
  reduced: boolean;
  start: number;
  /** False while the hero is scrolled out of view: nothing is drawn then. */
  visible: boolean;
  frames: number;
  /** performance.now() when the current nod started; nods counts every nod (exposed as data-nods). */
  nodAt: number;
  nods: number;
  introNodded: boolean;
};

const NOD_MS = 1400;
/** Starts a nod unless motion is reduced or one started under half a second ago. */
function startNod(L: Live, now: number) {
  if (L.reduced || now - L.nodAt < 500) return;
  L.nodAt = now;
  L.nods += 1;
}
/** Intro timing (s): the seam sweeps in from 0.4 to 1.6, the eyes open at 1.6, the bot nods at 1.7. */
const SWEEP_FROM = 0.4;
const SWEEP_LEN = 1.2;
const WAKE_AT = SWEEP_FROM + SWEEP_LEN;

const SHELL = new Set<HeroPieceName>(["body", "head", "neck", "back"]);
const HEAD_PIECES = new Set<HeroPieceName>(["head", "neck"]);
const LABELLED: PartId[] = ["esp32s3-devkitc1", "oled-1.3-sh1106", "servo-sg90", "buzzer-passive-12mm", "button-tact-12mm"];
const labelName = (id: PartId) =>
  ({ "esp32s3-devkitc1": "ESP32-S3 board", "oled-1.3-sh1106": '1.3" display', "servo-sg90": "SG90 servo", "buzzer-passive-12mm": "Buzzer", "button-tact-12mm": "Button" })[id as string] ??
  getPart(id).name;

const centreOf = (p: { box: { min: number[]; max: number[] } }): [number, number, number] => [
  (p.box.min[0] + p.box.max[0]) / 2,
  (p.box.min[1] + p.box.max[1]) / 2,
  (p.box.min[2] + p.box.max[2]) / 2,
];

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
    const out = {} as Record<HeroPieceName, { geo: THREE.BufferGeometry; edges: THREE.EdgesGeometry }>;
    for (const name of HERO_PIECES) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(decodeF32(mesh.pieces[name].positions), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(decodeF32(mesh.pieces[name].normals), 3));
      out[name] = { geo: g, edges: new THREE.EdgesGeometry(g, 28) };
    }
    return out;
  }, [mesh]);
  useEffect(
    () => () => {
      if (geos) for (const v of Object.values(geos)) (v.geo.dispose(), v.edges.dispose());
    },
    [geos],
  );
  return geos;
}

function Scene({ mesh, styleId, failed, live, hero, labels }: { mesh: LandingMesh | null; styleId: StyleId; failed: boolean; live: MutableRefObject<Live>; hero: MutableRefObject<HTMLElement | null>; labels: MutableRefObject<(HTMLDivElement | null)[]> }) {
  const { gl, scene, camera } = useThree();
  const geos = useGeometries(mesh);
  const face = useMemo(() => makeFaceTexture(), []);
  const rig = useRef<THREE.Group>(null);
  const model = useRef<THREE.Group>(null);
  const pivot = useRef<THREE.Group>(null);
  const shell = useRef<THREE.Group>(null);
  const headShell = useRef<THREE.Group>(null);
  const insides = useRef<THREE.Group>(null);
  const headInsides = useRef<THREE.Group>(null);
  const ghost = useRef<THREE.Group>(null);
  const floor = useRef<THREE.Mesh>(null);
  const partRefs = useRef<Map<PartId, THREE.Object3D>>(new Map());
  const shellMat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: "#e9603f", roughness: 0.48, clearcoat: 0.12, clearcoatRoughness: 0.6, sheen: 0.3, transparent: true, opacity: 0 }), []);
  const ghostLine = useMemo(() => new THREE.LineBasicMaterial({ color: 0xa7e3c2, transparent: true, opacity: 0.4 }), []);
  const ghostFill = useMemo(() => new THREE.MeshBasicMaterial({ color: 0xa7e3c2, transparent: true, opacity: 0.035, depthWrite: false }), []);
  const fade = useRef(0);

  useEffect(() => {
    const env = new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    return () => env.dispose();
  }, [gl, scene]);
  useEffect(() => {
    fade.current = 0;
  }, [mesh]);

  // Parts, wires and the nod axis come from the app's pure layout code, so they show even before
  // (or without) the prebuilt shell file; the file only adds the printed shell.
  const fallback = useMemo(() => {
    const proj = heroProject(styleId);
    return { placements: STYLES[styleId].layout(proj.parts, HERO_PARAMS), pins: proj.pins, pivotZ: STYLES[styleId].pivotZ(HERO_PARAMS) };
  }, [styleId]);
  const params = mesh?.params ?? HERO_PARAMS;
  const pivotZ = mesh?.pivotZ ?? fallback.pivotZ;
  const top = params.height + params.neckGap + params.headHeight;
  const placements = mesh?.placements ?? fallback.placements;
  const headParts = new Set(placements.filter((p) => p.piece === "head").map((p) => p.partId));
  const wires = useMemo(() => wireEnds(mesh?.pins ?? fallback.pins, placements), [mesh, fallback, placements]);

  useFrame((state, delta) => {
    const L = live.current;
    if (!L.visible) return;
    const now = performance.now();
    const el = hero.current;
    const canvasRect = gl.domElement.getBoundingClientRect();
    const heroRect = el?.getBoundingClientRect() ?? canvasRect;
    const W = canvasRect.width;
    const H = canvasRect.height;
    const phone = (el?.clientWidth ?? W) < 900;

    // Camera: frame the bot at ~45 % of the canvas height, shifted right on desktop.
    const cam = camera as THREE.PerspectiveCamera;
    const dist = top / 0.45 / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    cam.position.set(0, top * 0.62, dist);
    cam.lookAt(0, top * 0.46, 0);
    const fx = phone ? 0.5 : 0.62;
    cam.setViewOffset(W, H, -(fx - 0.5) * W, 0, W, H);
    cam.updateProjectionMatrix();

    // Rotation: only when dragged, with a soft inertia settle. Nothing turns on its own.
    if (!L.drag) {
      L.yaw += L.vel;
      L.vel *= 0.92;
      if (Math.abs(L.vel) < 1e-4) L.vel = 0;
    }
    if (rig.current) rig.current.rotation.set(L.pitch, L.yaw, 0);

    // One moving moment: eyes open when the sweep lands, one nod, then rest. Later nods only on request (CTA hover/focus).
    const t = (now - L.start) / 1000;
    if (!L.introNodded && t > WAKE_AT + 0.1) {
      L.introNodded = true;
      startNod(L, now);
    }
    if (pivot.current) {
      const n = (now - L.nodAt) / 1000;
      const len = NOD_MS / 1000;
      pivot.current.rotation.x = n >= 0 && n < len ? Math.sin(n * 9) * 0.16 * (1 - n / len) : 0;
    }
    const period = L.reduced ? 8 : 4.2;
    const asleep = !L.reduced && t < WAKE_AT;
    const d = new Date();
    face.draw(asleep || t % period > period - 0.15 ? 0.1 : 1, `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);

    // Seam: one intro sweep from the right, then it rests where it landed until someone moves it.
    const centre = new THREE.Vector3(0, top * 0.5, 0).project(cam);
    const rest = phone ? W * 0.5 : (centre.x * 0.5 + 0.5) * W + 24;
    if (!L.seamTouched) {
      if (L.reduced) L.seamX = rest;
      else {
        // Ease-out close to cubic-bezier(0.23, 1, 0.32, 1).
        const k = Math.min(1, Math.max(0, (t - SWEEP_FROM) / SWEEP_LEN));
        const e = 1 - Math.pow(1 - k, 4);
        L.seamX = W + 40 + (rest - W - 40) * e;
      }
    }
    if (W > 60) L.seamX = Math.min(W - 30, Math.max(30, L.seamX));
    const seamPage = L.seamX + canvasRect.left - heroRect.left;
    if (el) {
      el.style.setProperty("--seam", `${seamPage}px`);
      el.dataset.seam = String(Math.round(L.seamX));
      el.dataset.yaw = L.yaw.toFixed(2);
      el.dataset.nods = String(L.nods);
      el.querySelector(".hero-seam")?.setAttribute("aria-valuenow", String(Math.round((L.seamX / W) * 100)));
      // Ready once a frame with the shell has been drawn (or the shell failed to load).
      el.dataset.parts = String(partRefs.current.size);
      // Where the seam cuts the bot, in the bot's own millimetres (left edge = 0).
      const mmEl = el.querySelector(".hero-seam .mm");
      if (mmEl && model.current) {
        const half = params.width / 2;
        const a = model.current.localToWorld(new THREE.Vector3(-half, 0, params.height / 2)).project(cam);
        const b = model.current.localToWorld(new THREE.Vector3(half, 0, params.height / 2)).project(cam);
        const xa = (a.x * 0.5 + 0.5) * W;
        const xb = (b.x * 0.5 + 0.5) * W;
        const span = xb - xa;
        const f = Math.abs(span) < 1 ? 0.5 : Math.min(1, Math.max(0, (L.seamX - xa) / span));
        mmEl.textContent = `cut at ${Math.round(f * params.width)} mm`;
      }
      el.dataset.shell = geos ? "ready" : failed ? "missing" : "loading";
      if ((geos || failed) && W > 0) el.dataset.ready = "true";
    }

    // Fade the shell in when a body arrives.
    fade.current = Math.min(1, fade.current + delta / 0.3);
    shellMat.opacity = fade.current;
    shellMat.transparent = fade.current < 1;
    shellMat.depthWrite = fade.current >= 1;

    // Two passes: the printed object on the left, what we work out on the right.
    const show = (left: boolean) => {
      if (shell.current) shell.current.visible = left;
      if (headShell.current) headShell.current.visible = left;
      if (insides.current) insides.current.visible = !left;
      if (headInsides.current) for (const c of headInsides.current.children) c.visible = !left || c.userData.partId === "oled-1.3-sh1106";
      if (ghost.current) ghost.current.visible = !left;
      if (floor.current) floor.current.visible = left;
    };
    const dpr = gl.getPixelRatio();
    void dpr;
    gl.setScissorTest(true);
    gl.setViewport(0, 0, W, H);
    // Shadows only matter on the printed side: refresh the shadow map once per frame, not per pass.
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    show(true);
    gl.setScissor(0, 0, Math.max(0, L.seamX), H);
    gl.render(scene, cam);
    show(false);
    gl.setScissor(L.seamX, 0, Math.max(0, W - L.seamX), H);
    gl.render(scene, cam);
    gl.setScissorTest(false);
    L.frames += 1;
    if (el) el.dataset.frames = String(L.frames);

    // Labels sit right of the seam, beside their parts.
    const v = new THREE.Vector3();
    const spots = LABELLED.map((id, i) => {
      const obj = partRefs.current.get(id);
      if (!obj) return { i, x: 0, y: 0, ok: false };
      obj.getWorldPosition(v);
      v.project(cam);
      return { i, x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, ok: true };
    }).sort((a, b) => a.y - b.y);
    let lastY = -1e9;
    spots.forEach(({ i, x, y: y0, ok }) => {
      const lab = labels.current[i];
      if (!lab) return;
      if (!ok) {
        lab.style.opacity = "0";
        return;
      }
      let y = y0;
      if (y - lastY < 18) y = lastY + 18;
      lastY = y;
      const lx = Math.max(x + 40, L.seamX + 48);
      lab.style.left = `${lx + canvasRect.left - heroRect.left}px`;
      lab.style.top = `${y + canvasRect.top - heroRect.top}px`;
      lab.style.setProperty("--lead", `${Math.max(12, lx - x - 8)}px`);
      lab.style.opacity = x > L.seamX + 4 ? "1" : "0";
    });
    void state;
  }, 1);

  const reg = (id: PartId) => (o: THREE.Object3D | null) => {
    if (o) partRefs.current.set(id, o);
    else partRefs.current.delete(id);
  };

  return (
    <>
      <directionalLight position={[-300, 700, 600]} intensity={2.4} color={0xfff4e6} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-200} shadow-camera-right={200} shadow-camera-top={250} shadow-camera-bottom={-100} />
      <directionalLight position={[500, 300, -400]} intensity={1.1} color={0xbdf3d6} />
      <hemisphereLight args={[0xeaf6ee, 0x10241a, 0.45]} />
      <mesh ref={floor} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[3000, 3000]} />
        <shadowMaterial opacity={0.32} />
      </mesh>
      <group ref={rig}>
        {/* model space: millimetres, Z up, front is −Y */}
        <group ref={model} rotation={[-Math.PI / 2, 0, 0]}>
          <group ref={shell}>
            {geos &&
              HERO_PIECES.filter((n) => SHELL.has(n) && !HEAD_PIECES.has(n)).map((n) => <mesh key={n} geometry={geos[n].geo} material={shellMat} castShadow receiveShadow />)}
          </group>
          <group ref={insides}>
            {placements
              .filter((p) => !headParts.has(p.partId) && LABELLED.includes(p.partId))
              .map((p) => (
                <group key={p.partId}>
                  <PartModel placement={p} />
                  <group ref={reg(p.partId)} position={centreOf(p)} />
                </group>
              ))}
            {wires.map((w) => (
              <Wire key={w.key} from={w.from} to={w.to} color={w.color} />
            ))}
          </group>
          <group ref={ghost}>
            {geos &&
              HERO_PIECES.filter((n) => !HEAD_PIECES.has(n)).map((n) => (
                <group key={n}>
                  <lineSegments geometry={geos[n].edges} material={ghostLine} />
                  <mesh geometry={geos[n].geo} material={ghostFill} />
                </group>
              ))}
          </group>
          <group position={[0, 0, pivotZ]}>
            <group ref={pivot}>
              <group position={[0, 0, -pivotZ]}>
                <group ref={headShell}>{geos && ["head", "neck"].map((n) => <mesh key={n} geometry={geos[n as HeroPieceName].geo} material={shellMat} castShadow receiveShadow />)}</group>
                <group ref={headInsides}>
                  {placements
                    .filter((p) => headParts.has(p.partId) && LABELLED.includes(p.partId))
                    .map((p) => (
                      <group key={p.partId} userData={{ partId: p.partId }}>
                        <PartModel placement={p} faceTexture={face.texture} />
                        <group ref={reg(p.partId)} position={centreOf(p)} />
                      </group>
                    ))}
                  {geos &&
                    ["head", "neck"].map((n) => (
                      <group key={`g-${n}`} userData={{ partId: "ghost" }}>
                        <lineSegments geometry={geos[n as HeroPieceName].edges} material={ghostLine} />
                        <mesh geometry={geos[n as HeroPieceName].geo} material={ghostFill} />
                      </group>
                    ))}
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>
    </>
  );
}

export function SeamHero() {
  const heroRef = useRef<HTMLElement | null>(null);
  const labels = useRef<(HTMLDivElement | null)[]>([]);
  const live = useRef<Live>({ seamX: 1e5, seamTouched: false, seamDrag: false, yaw: -0.42, pitch: 0, vel: 0, drag: null, lastTouch: -1e9, reduced: false, start: 0, visible: true, frames: 0, nodAt: -1e9, nods: 0, introNodded: false });
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [styleId, setStyleId] = useState<StyleId>("rounded-cube");
  const [mesh, setMesh] = useState<LandingMesh | null>(null);
  const [failed, setFailed] = useState(false);
  const cache = useRef<Partial<Record<StyleId, LandingMesh>>>({});
  const wanted = useRef<StyleId>("rounded-cube");

  useEffect(() => {
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => {
      live.current.visible = e.isIntersecting;
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    live.current.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    live.current.start = performance.now();
    setWebgl(webglAvailable());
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
        if (!cancelled && wanted.current === styleId) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [styleId]);

  useEffect(() => {
    if (mesh && heroRef.current) heroRef.current.dataset.style = mesh.styleId;
  }, [mesh]);

  // Seam: pointer drag and keyboard.
  const seamDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    live.current.seamDrag = true;
    live.current.seamTouched = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const seamMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!live.current.seamDrag || !heroRef.current) return;
    const canvas = heroRef.current.querySelector("canvas");
    const left = canvas?.getBoundingClientRect().left ?? 0;
    live.current.seamX = e.clientX - left;
  };
  const seamUp = () => {
    live.current.seamDrag = false;
  };
  const seamKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const W = heroRef.current?.querySelector("canvas")?.getBoundingClientRect().width ?? window.innerWidth;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      live.current.seamTouched = true;
      live.current.seamX += (e.key === "ArrowLeft" ? -1 : 1) * W * 0.04;
    }
  };

  // Rotation: drag on the canvas.
  const canvasDown = (e: React.PointerEvent) => {
    const L = live.current;
    L.drag = { x: e.clientX, y: e.clientY, yaw: L.yaw, pitch: L.pitch, lx: e.clientX, lt: performance.now() };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const canvasMove = (e: React.PointerEvent) => {
    const L = live.current;
    if (!L.drag) return;
    const now = performance.now();
    L.yaw = L.drag.yaw + (e.clientX - L.drag.x) * 0.0085;
    L.pitch = Math.max(-0.45, Math.min(0.35, L.drag.pitch + (e.clientY - L.drag.y) * 0.004));
    L.vel = (((e.clientX - L.drag.lx) * 0.0085) / Math.max(1, now - L.drag.lt)) * 16;
    L.drag.lx = e.clientX;
    L.drag.lt = now;
    L.lastTouch = now;
  };
  const canvasUp = () => {
    live.current.drag = null;
    live.current.lastTouch = performance.now();
  };

  const seamPct = 50;
  return (
    <section ref={heroRef} data-hero className="hero" data-style={styleId}>
      <div className="hero-left" aria-hidden />
      <div className="hero-blue" aria-hidden>
        <pre className="hero-code">{mesh?.firmware ?? ""}</pre>
      </div>
      <div className="hero-canvas" onPointerDown={canvasDown} onPointerMove={canvasMove} onPointerUp={canvasUp} onPointerCancel={canvasUp}>
        {webgl === false ? (
          <img className="hero-fallback" src="/landing/seam-fallback.png" alt="A Poiara desk bot split in two: the printed body on the left, its parts and wires on the right" />
        ) : webgl ? (
          <Canvas shadows dpr={[1, 2]} gl={{ antialias: true, alpha: true }} camera={{ fov: 26, near: 10, far: 6000 }} aria-label="3D model of a Poiara desk bot" onCreated={({ gl }) => { gl.setClearColor(0x000000, 0); gl.toneMapping = THREE.ACESFilmicToneMapping; }}>
            <Scene mesh={mesh} styleId={styleId} failed={failed} live={live} hero={heroRef} labels={labels} />
          </Canvas>
        ) : null}
        <ul className="sr-only">
          {LABELLED.map((id) => (
            <li key={id}>{labelName(id)}</li>
          ))}
        </ul>
      </div>

      <nav className="hero-nav">
        <span className="hero-brand">Poiara</span>
        <span className="hero-links">
          <a href="#how">How it works</a>
          <a href="#makes">Makes</a>
          <a href="https://github.com/pvs156/Poiara">GitHub</a>
        </span>
      </nav>
      <div className="hero-side l">What you print</div>
      <div className="hero-side r">What we work out</div>
      <div className="hero-bodies" role="group" aria-label="Body">
        <span>Body</span>
        {STYLE_IDS.map((id) => (
          <button key={id} className={styleId === id ? "on" : ""} aria-pressed={styleId === id} onClick={() => setStyleId(id)}>
            {STYLES[id].name}
          </button>
        ))}
      </div>
      <div className="hero-copy">
        <h1>
          Print something
          <br />
          that <em>does</em> something.
        </h1>
        <p>Tell us what it should do. We work out the parts, the wiring and the code. You print it and put it together.</p>
        <Link
          href="/make"
          data-cta
          className="hero-cta"
          onClick={startFresh}
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse" && matchMedia("(hover: hover) and (pointer: fine)").matches) startNod(live.current, performance.now());
          }}
          onFocus={() => startNod(live.current, performance.now())}
        >
          Start with a sentence
        </Link>
      </div>
      <div
        className="hero-seam"
        role="slider"
        aria-label="Look inside"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={seamPct}
        tabIndex={0}
        onPointerDown={seamDown}
        onPointerMove={seamMove}
        onPointerUp={seamUp}
        onPointerCancel={seamUp}
        onKeyDown={seamKey}
      >
        <div className="ln" />
        <div className="knob">⟷</div>
        <div className="mm" aria-hidden />
      </div>
      {LABELLED.map((id, i) => (
        <div key={id} className="hero-label" ref={(el) => { labels.current[i] = el; }}>
          {labelName(id)}
        </div>
      ))}
      <div className="hero-hint">Drag to turn it · drag the line to look inside</div>
    </section>
  );
}
