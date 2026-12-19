"use client";
/* THROWAWAY SPIKE (direction A, "exploded scroll"). Not product code: no tests, desktop only. */
import Link from "next/link";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { memo, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { STYLES } from "@/geometry/styles";
import type { PartId } from "@/model/ids";
import { PartModel, Wire } from "@/ui/parts3d";
import { wireEnds } from "@/ui/wireEnds";
import { startFresh } from "@/ui/state";
import { decodeF32, HERO_PIECES, HERO_PARAMS, heroProject, type LandingMesh, type HeroPieceName } from "@/landing/meshData";
import { makeFaceTexture } from "@/landing/faceTexture";
import "./exploded.css";

const SHOWN: PartId[] = ["esp32s3-devkitc1", "oled-1.3-sh1106", "servo-sg90", "buzzer-passive-12mm", "button-tact-12mm"];
const NAMES: Record<string, string> = { "esp32s3-devkitc1": "ESP32-S3 board", "oled-1.3-sh1106": '1.3" display', "servo-sg90": "SG90 servo", "buzzer-passive-12mm": "Buzzer", "button-tact-12mm": "Button" };

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
/** 0 before a, 1 after b, eased in between. */
const seg = (p: number, a: number, b: number) => ease(clamp((p - a) / (b - a)));

/** Where each shell piece flies to when the bot comes apart (model mm, Z up, front −Y). */
const PIECE_OUT: Record<HeroPieceName, [number, number, number]> = { body: [0, 0, 0], neck: [0, 0, 46], head: [0, -10, 96], back: [0, 120, 10] };
/** Where each part floats to, relative to where it's mounted. */
const PART_OUT: Record<string, [number, number, number]> = {
  "esp32s3-devkitc1": [-120, -90, 10],
  "servo-sg90": [120, -70, 20],
  "buzzer-passive-12mm": [-150, -40, 40],
  "button-tact-12mm": [150, -30, 50],
  "oled-1.3-sh1106": [0, -110, 30],
};

const CHAPTERS = [
  { at: 0.0, word: "NOD", n: "", title: "", body: "" },
  { at: 0.12, word: "SHAPE", n: "01", title: "Shape it.", body: "Poiara sizes a printable body around the parts you need. Four pieces, no supports to fight." },
  { at: 0.38, word: "WIRE", n: "02", title: "Wire it.", body: "Every wire, pin to pin, shown in 3D before you touch a thing." },
  { at: 0.58, word: "CODE", n: "03", title: "Code it.", body: "The code is written for your parts and installed from your browser." },
  { at: 0.78, word: "BUILD", n: "04", title: "Build it.", body: "Print it, put it together, and it's yours. It tells the time and nods at you." },
];

function useMesh() {
  const [mesh, setMesh] = useState<LandingMesh | null>(null);
  useEffect(() => {
    fetch("/landing/rounded-cube.json")
      .then((r) => (r.ok ? r.json() : null))
      .then(setMesh)
      .catch(() => setMesh(null));
  }, []);
  return mesh;
}

const Bot = memo(function Bot({ mesh, progress }: { mesh: LandingMesh; progress: MutableRefObject<number> }) {
  const { gl, scene } = useThree();
  const face = useMemo(() => makeFaceTexture(), []);
  const geos = useMemo(() => {
    const out = {} as Record<HeroPieceName, THREE.BufferGeometry>;
    for (const n of HERO_PIECES) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(decodeF32(mesh.pieces[n].positions), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(decodeF32(mesh.pieces[n].normals), 3));
      out[n] = g;
    }
    return out;
  }, [mesh]);
  const shellMat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: "#e9603f", roughness: 0.5, clearcoat: 0.15, sheen: 0.3, transparent: true }), []);
  const proj = useMemo(() => heroProject("rounded-cube"), []);
  const placements = mesh.placements ?? STYLES["rounded-cube"].layout(proj.parts, HERO_PARAMS);
  const wires = useMemo(() => wireEnds(mesh.pins, placements), [mesh, placements]);
  const pieceRefs = useRef<Partial<Record<HeroPieceName, THREE.Mesh>>>({});
  const partRefs = useRef<Map<string, THREE.Group>>(new Map());
  const labelRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const rig = useRef<THREE.Group>(null);
  const pivot = useRef<THREE.Group>(null);
  const wireGroup = useRef<THREE.Group>(null);

  useEffect(() => {
    const env = new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    return () => env.dispose();
  }, [gl, scene]);

  useFrame(({ clock, camera }) => {
    const p = progress.current;
    const apart = seg(p, 0.12, 0.3) - seg(p, 0.76, 0.9); // shell pieces fly apart, then close
    const out = seg(p, 0.14, 0.3) - seg(p, 0.36, 0.46); // parts float out, then settle back to their mounts
    const ghost = seg(p, 0.3, 0.38) - seg(p, 0.74, 0.82); // shell fades so the insides show while wiring and coding
    const wired = seg(p, 0.42, 0.54);
    const alive = seg(p, 0.6, 0.66);
    // Dolly in while wiring and coding, so the small parts read; back out for the finished bot.
    const zoom = seg(p, 0.38, 0.46) - seg(p, 0.74, 0.84);
    camera.position.set(0, 190 - 60 * zoom, 820 - 340 * zoom);
    camera.lookAt(0, 122 - 40 * zoom, 0);

    for (const n of HERO_PIECES) {
      const m = pieceRefs.current[n];
      if (!m) continue;
      const o = PIECE_OUT[n];
      m.position.set(o[0] * apart, o[1] * apart, o[2] * apart);
    }
    shellMat.opacity = 1 - 0.9 * ghost;
    shellMat.depthWrite = ghost < 0.5;

    for (const [id, g] of partRefs.current) {
      const o = PART_OUT[id] ?? [0, 0, 0];
      g.position.set(o[0] * out, o[1] * out, o[2] * out);
      const lab = labelRefs.current.get(id);
      if (lab) lab.style.opacity = String(out);
    }
    wireGroup.current?.traverse((c) => {
      const mat = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (mat && "opacity" in mat) {
        mat.transparent = true;
        mat.opacity = wired;
      }
    });
    if (wireGroup.current) wireGroup.current.visible = wired > 0.01;

    const t = clock.elapsedTime;
    face.draw(alive > 0.5 ? (t % 4.2 > 4.05 ? 0.1 : 1) : 0.1, alive > 0.5 ? "09:41" : "");
    // Turn with the scroll; nod once the build lands.
    if (rig.current) rig.current.rotation.y = -0.55 + p * 1.1;
    const nod = seg(p, 0.9, 0.97);
    if (pivot.current) pivot.current.rotation.x = nod > 0 && nod < 1 ? Math.sin(nod * Math.PI * 3) * 0.18 * (1 - nod) : 0;
  });

  const headParts = new Set(placements.filter((pl) => pl.piece === "head").map((pl) => pl.partId));
  const part = (pl: (typeof placements)[number], withFace: boolean) => (
    <group
      key={pl.partId}
      ref={(g) => {
        if (g) partRefs.current.set(pl.partId, g);
        else partRefs.current.delete(pl.partId);
      }}
    >
      <PartModel placement={pl} faceTexture={withFace ? face.texture : undefined} />
      <Html position={[(pl.box.min[0] + pl.box.max[0]) / 2, pl.box.min[1] - 6, pl.box.max[2] + 8]} center zIndexRange={[5, 0]}>
        <div
          className="xp-label"
          ref={(el) => {
            if (el) labelRefs.current.set(pl.partId, el);
            else labelRefs.current.delete(pl.partId);
          }}
        >
          {NAMES[pl.partId]}
        </div>
      </Html>
    </group>
  );

  const pz = mesh.pivotZ;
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
        <group rotation={[-Math.PI / 2, 0, 0]}>
          {(["body", "back"] as HeroPieceName[]).map((n) => (
            <mesh key={n} ref={(m) => void (m ? (pieceRefs.current[n] = m) : delete pieceRefs.current[n])} geometry={geos[n]} material={shellMat} castShadow receiveShadow />
          ))}
          {placements.filter((pl) => SHOWN.includes(pl.partId) && !headParts.has(pl.partId)).map((pl) => part(pl, false))}
          <group ref={wireGroup}>
            {wires.map((w) => (
              <Wire key={w.key} from={w.from} to={w.to} color={w.color} />
            ))}
          </group>
          <group position={[0, 0, pz]}>
            <group ref={pivot}>
              <group position={[0, 0, -pz]}>
                {(["neck", "head"] as HeroPieceName[]).map((n) => (
                  <mesh key={n} ref={(m) => void (m ? (pieceRefs.current[n] = m) : delete pieceRefs.current[n])} geometry={geos[n]} material={shellMat} castShadow receiveShadow />
                ))}
                {placements.filter((pl) => SHOWN.includes(pl.partId) && headParts.has(pl.partId)).map((pl) => part(pl, true))}
              </group>
            </group>
          </group>
        </group>
      </group>
    </>
  );
});

export function ExplodedSpike() {
  const mesh = useMesh();
  const track = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const [chapter, setChapter] = useState(0);
  const [typed, setTyped] = useState(0);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const el = track.current;
      if (el) {
        const r = el.getBoundingClientRect();
        const p = clamp(-r.top / (r.height - innerHeight));
        progress.current = p;
        let c = 0;
        CHAPTERS.forEach((ch, i) => (p >= ch.at ? (c = i) : 0));
        setChapter((old) => (old === c ? old : c));
        const ty = Math.round(seg(p, 0.6, 0.76) * 200) / 200;
        setTyped((old) => (old === ty ? old : ty));
        document.documentElement.style.setProperty("--xp-p", p.toFixed(4));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const ch = CHAPTERS[chapter];
  const code = mesh?.firmware ?? "";
  const shownCode = code.slice(0, Math.floor(code.length * Math.min(1, typed * 1.0)));
  const wires = mesh ? wireEnds(mesh.pins, mesh.placements).length : 0;
  const lines = code.split("\n").length;
  const facts: Record<string, [string, string][]> = {
    "01": [["Printed pieces", "4"], ["Body", "Rounded cube"], ["Size", `${HERO_PARAMS.width} × ${HERO_PARAMS.depth} mm`]],
    "02": [["Parts", String(SHOWN.length)], ["Wires", String(wires)], ["Soldering", "Flagged per part"]],
    "03": [["Lines of code", String(lines)], ["Board", "ESP32-S3"], ["Install", "From Chrome or Edge"]],
    "04": [["Tells the time", "Yes"], ["Nods", "Yes"], ["Yours", "Yes"]],
  };

  return (
    <main className="xp">
      <nav className="xp-nav">
        <span className="xp-brand">Poiara</span>
        <span className="xp-spike">Prototype · direction A</span>
        <Link href="/make" onClick={startFresh} className="xp-nav-cta">
          Start with a sentence
        </Link>
      </nav>
      <div ref={track} className="xp-track">
        <div className="xp-stage">
          <div className={`xp-word${chapter === 2 || chapter === 3 ? " quiet" : ""}`} aria-hidden key={ch.word}>
            {ch.word}
          </div>
          <div className="xp-canvas">
            {mesh && (
              <Canvas shadows dpr={[1, 2]} gl={{ antialias: true, alpha: true }} camera={{ fov: 24, near: 10, far: 8000, position: [0, 210, 760] }} onCreated={({ gl, camera }) => { gl.setClearColor(0, 0); gl.toneMapping = THREE.ACESFilmicToneMapping; camera.lookAt(0, 122, 0); }}>
                <Bot mesh={mesh} progress={progress} />
              </Canvas>
            )}
          </div>

          {chapter === 0 ? (
            <div className="xp-hero">
              <h1>
                Print something
                <br />
                that <em>does</em> something.
              </h1>
              <p>Tell us what it should do. We work out the parts, the wiring and the code. You print it and put it together.</p>
              <div className="xp-scroll">Scroll to take it apart</div>
            </div>
          ) : (
            <div className="xp-caption" key={ch.n}>
              <div className="xp-num">{ch.n}</div>
              <h2>{ch.title}</h2>
              <p>{ch.body}</p>
              {ch.n === "04" && (
                <Link href="/make" onClick={startFresh} className="xp-cta">
                  Start with a sentence
                </Link>
              )}
            </div>
          )}

          {chapter > 0 && (
            <dl className="xp-facts" key={`f-${ch.n}`}>
              {facts[ch.n].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          )}

          <pre className="xp-code" style={{ opacity: typed > 0 && typed < 1.01 && chapter === 3 ? 1 : 0 }}>
            {shownCode}
            <span className="xp-caret" />
          </pre>

          <div className="xp-sentence">“a robot that tells the time and nods at me”</div>
          <div className="xp-rail" aria-hidden>
            {CHAPTERS.slice(1).map((c, i) => (
              <span key={c.n} className={i + 1 <= chapter ? "on" : ""}>
                {c.n} {c.word.toLowerCase()}
              </span>
            ))}
          </div>
        </div>
      </div>
      <footer className="xp-end">
        <p>That was one sentence. What would yours be?</p>
        <Link href="/make" onClick={startFresh} className="xp-cta">
          Start with a sentence
        </Link>
      </footer>
    </main>
  );
}
