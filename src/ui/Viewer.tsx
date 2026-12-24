"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { BuiltPiece } from "@/geometry/build";
import type { Placement } from "@/geometry/types";
import type { PartId, PieceName } from "@/model/ids";
import type { PinAssignment } from "@/model/project";
import { screenPicture, studioLight } from "@/landing/stage/materials";
import { clockText } from "@/landing/stage/util";
import { getPart } from "@/catalog/parts";
import { visibleArea } from "@/geometry/styles";
import { drawnAt } from "./guide/wireDraw";
import { wireEnds as wireEndsOf } from "./wireEnds";

export type CameraView = "front" | "back" | "left" | "right" | "top" | "bottom" | "iso";

export type AnimSpec = {
  target: PartId | "head" | "back" | "pin";
  kind: "slide" | "rotate" | "fade" | "wire";
  /** slide: offset in mm the target starts at; rotate: degrees about the nod axis; wire: ms to wait before drawing it */
  from: [number, number, number] | number;
  ms: number;
  /** wire: which of the viewer's `wires` is drawn on, by position. */
  wire?: number;
};

export type ViewerProps = {
  pieces: BuiltPiece[] | null;
  placements: Placement[];
  color: string;
  pivotZ: number;
  size: { width: number; depth: number; height: number; top: number };
  showPieces?: PieceName[] | "all";
  showParts?: PartId[] | "all" | "none";
  highlight?: PartId[];
  /** What its screen shows when the parts are not drawn; without it the screen is dark. */
  screen?: { face: boolean; clock: boolean };
  ghost?: boolean;
  exploded?: number;
  nodDeg?: number;
  nodAnimate?: boolean;
  camera?: CameraView;
  /** Height in px of the controls that lie over the model, above and below: the camera stands back to clear them. */
  overlay?: number;
  wires?: PinAssignment[];
  /** The one wire being worked on, by its place in `wires`: the others are drawn faint. */
  focusWire?: number;
  anim?: AnimSpec[];
  animKey?: string | number;
  onReady?: (canvas: HTMLCanvasElement) => void;
};

const PART_COLOR: Partial<Record<PartId, string>> = {
  "esp32s3-waveshare": "#2b6cb0",
  "ips-2.4-ili9341": "#111827",
  "buzzer-ps1240": "#2d3748",
  "button-adafruit-4431": "#e53e3e",
  "esp32s3-devkitc1": "#2b6cb0",
  "oled-1.3-sh1106": "#1a202c",
  "ips-2.4-st7789": "#111827",
  "buzzer-passive-12mm": "#2d3748",
  "button-tact-12mm": "#e53e3e",
  "servo-sg90": "#3182ce",
};

const WIRE_HEX: Record<string, string> = { red: "#e53e3e", black: "#1a1a1a", blue: "#3182ce", yellow: "#ecc94b", orange: "#dd6b20", green: "#38a169" };

function PieceMesh({ piece, color, ghost, visible }: { piece: BuiltPiece; color: string; ghost: boolean; visible: boolean }) {
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(piece.mesh.positions, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(piece.mesh.normals, 3));
    return g;
  }, [piece]);
  useEffect(() => () => geom.dispose(), [geom]);
  return (
    <mesh geometry={geom} visible={visible} castShadow receiveShadow>
      <meshPhysicalMaterial
        color={piece.name === "pin" ? "#8a8a8a" : piece.name === "frame" ? "#121316" : color}
        roughness={0.5}
        sheen={piece.name === "frame" ? 0 : 0.35}
        sheenRoughness={0.6}
        sheenColor="#ffffff"
        clearcoat={0.08}
        clearcoatRoughness={0.5}
        shadowSide={THREE.BackSide}
        transparent={ghost}
        opacity={ghost ? 0.18 : 1}
        depthWrite={!ghost}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

/** The glass right behind the frame, with what the bot shows on it. Without it the bot has a hole for a face. */
function Screen({ frame, display, show }: { frame: BuiltPiece; display: Placement; show?: { face: boolean; clock: boolean } }) {
  const picture = useMemo(() => screenPicture(), []);
  useEffect(() => () => picture.texture.dispose(), [picture]);
  const still = useMemo(() => matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const { invalidate } = useThree();
  const box = useMemo(() => new THREE.Box3().setFromArray(frame.mesh.positions as unknown as number[]), [frame]);
  useFrame(() => {
    const t = performance.now() / 1000;
    const blink = t % 3.7;
    const now = new Date();
    picture.draw({
      off: !show,
      face: !!show?.face,
      time: show && (show.clock || !show.face) ? clockText(now.getHours() * 60 + now.getMinutes()) : "",
      msg: "",
      happy: false,
      open: still || blink <= 3.55 ? 1 : Math.max(0.06, Math.abs((blink - 3.625) / 0.075)),
      look: 0,
      lookY: 0,
      progress: null,
    });
    // Only a lit screen moves on its own: it blinks, and its clock goes on.
    if (show) invalidate();
  });
  const seen = visibleArea(getPart(display.partId));
  const [x, z] = [0, 2].map((k) => (display.box.min[k] + display.box.max[k]) / 2);
  const y = box.max.y + 0.1;
  return (
    <group>
      <mesh position={[(box.min.x + box.max.x) / 2, y + 0.3, (box.min.z + box.max.z) / 2]}>
        <boxGeometry args={[box.max.x - box.min.x - 3, 0.6, box.max.z - box.min.z - 1.5]} />
        <meshPhysicalMaterial color="#0a0d10" roughness={0.16} clearcoat={1} clearcoatRoughness={0.05} />
      </mesh>
      <mesh position={[x + seen.offX, y - 0.05, z + seen.offY]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[seen.w, seen.h]} />
        <meshBasicMaterial map={picture.texture} transparent toneMapped={false} depthWrite={false} />
      </mesh>
    </group>
  );
}

function PartBox({ p, highlighted, dim }: { p: Placement; highlighted: boolean; dim: boolean }) {
  const [x0, y0, z0] = p.box.min;
  const [x1, y1, z1] = p.box.max;
  const c = PART_COLOR[p.partId] ?? "#718096";
  return (
    <mesh position={[(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]}>
      <boxGeometry args={[x1 - x0, y1 - y0, z1 - z0]} />
      <meshStandardMaterial
        color={highlighted ? "#f6ad55" : c}
        emissive={highlighted ? "#dd6b20" : "#000"}
        emissiveIntensity={highlighted ? 0.6 : 0}
        transparent
        opacity={dim ? 0.15 : 0.95}
      />
    </mesh>
  );
}

/** The tube's shape: segments along it and around it. */
const TUBE = { along: 40, around: 8 };

/**
 * Wire from the part's box to a board pin position, drawn as a tube. With `draw` it is drawn on from the part to the
 * pin, starting `from` ms after the animation starts (`t0`).
 */
function Wire({ from, to, color, faint = false, draw, t0 }: { from: THREE.Vector3; to: THREE.Vector3; color: string; faint?: boolean; draw?: AnimSpec; t0: React.RefObject<number> }) {
  const tube = useRef<THREE.Mesh>(null);
  const start = useRef<THREE.Mesh>(null);
  const end = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (!tube.current || !start.current || !end.current) return;
    const k = drawnAt(draw, performance.now() - t0.current);
    tube.current.geometry.setDrawRange(0, k === 1 ? Infinity : Math.floor(k * TUBE.along) * TUBE.around * 6);
    start.current.visible = k > 0;
    end.current.visible = k === 1;
  });
  const geom = useMemo(() => {
    const mid = from.clone().add(to).multiplyScalar(0.5);
    mid.z += 18;
    const curve = new THREE.CatmullRomCurve3([from, mid, to]);
    return new THREE.TubeGeometry(curve, TUBE.along, 0.9, TUBE.around, false);
  }, [from, to]);
  useEffect(() => () => geom.dispose(), [geom]);
  return (
    <group>
      <mesh ref={tube} geometry={geom}>
        {/* A new material when it turns faint or back: three.js fixes a material's transparency when it is first drawn. */}
        <meshStandardMaterial key={String(faint)} color={WIRE_HEX[color] ?? color} emissive={WIRE_HEX[color] ?? color} emissiveIntensity={0.25} transparent={faint} opacity={faint ? 0.15 : 1} />
      </mesh>
      {[from, to].map((v, i) => (
        <mesh key={i} ref={i === 0 ? start : end} position={v}>
          <sphereGeometry args={[2.2, 16, 16]} />
          <meshStandardMaterial key={String(faint)} color="#f6e05e" emissive="#f6e05e" emissiveIntensity={faint ? 0 : 1.2} transparent={faint} opacity={faint ? 0.15 : 1} />
        </mesh>
      ))}
    </group>
  );
}

/** How much further back to stand so the model clears `overlay` px of controls. The fitted sphere is bigger than the bot, so part of it may be covered. */
export function roomFor(height: number, overlay: number): number {
  if (!overlay) return 1;
  return Math.min(1.8, Math.max(1, (0.72 * height) / Math.max(1, height - overlay)));
}

/** How much of a drag's coasting goes in one picture of `s` seconds. Three.js takes 5 % off for each picture, however long it took: a slow computer went on turning for most of a minute. */
export const coasting = (s: number): number => 1 - Math.pow(0.95, 60 * Math.min(0.25, s));

/** Before the controls move the camera (-1 in drei). */
function Coasting() {
  useFrame(({ controls }, s) => {
    if (controls) (controls as unknown as { dampingFactor: number }).dampingFactor = coasting(s);
  }, -2);
  return null;
}

function CameraRig({ view, center, radius, overlay }: { view: CameraView; center: THREE.Vector3; radius: number; overlay: number }) {
  const { camera, controls, size, invalidate } = useThree() as unknown as {
    invalidate: () => void;
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; update: () => void } | null;
    size: { width: number; height: number };
  };
  const aspect = size.width / Math.max(1, size.height);
  // Fit the bounding sphere in both the vertical and the (narrower) horizontal field of view.
  const dist = (radius / Math.sin(((camera.fov / 2) * Math.PI) / 180)) * 1.08 * Math.max(1 / Math.min(1, aspect), roomFor(size.height, overlay));
  useEffect(() => {
    // Model coordinates: X right, Y back, Z up. Front of the bot faces -Y.
    const dir: Record<CameraView, [number, number, number]> = {
      front: [0, -1, 0.0001],
      back: [0, 1, 0.0001],
      left: [-1, 0, 0.0001],
      right: [1, 0, 0.0001],
      top: [0, -0.0001, 1],
      bottom: [0, -0.0001, -1],
      iso: [0.8, -1.1, 0.7],
    };
    const d = new THREE.Vector3(...dir[view]).normalize().multiplyScalar(dist);
    camera.position.copy(center.clone().add(d));
    camera.up.set(0, 0, 1);
    camera.lookAt(center);
    if (controls) {
      controls.target.copy(center);
      controls.update();
    }
    invalidate();
  }, [view, center, dist, camera, controls, invalidate]);
  return null;
}

/** The parts move this far apart at most in the exploded view (with the slides of the guide), in mm. */
const APART = 70;
/**
 * The light that casts shadows, sized to the bot. The default shadow area is 10 mm wide and has no bias: its edge and
 * its stripes showed as a dark hatched patch on a round body. The direction is the same for every size.
 */
export function shadowFor(size: ViewerProps["size"]) {
  const half = Math.hypot(size.width / 2, size.depth / 2, size.top) + APART;
  const position = new THREE.Vector3(120, -160, 260).setLength(2 * half);
  const mapSize = 2048;
  // One and a half shadow pixels off the surface, in mm.
  return { half, near: half * 0.9, far: half * 3.1, mapSize, normalBias: (1.5 * 2 * half) / mapSize, position: position.toArray() as [number, number, number] };
}

function Scene(props: ViewerProps) {
  const {
    pieces,
    placements,
    color,
    pivotZ,
    size,
    showPieces = "all",
    showParts = "none",
    highlight = [],
    ghost = false,
    exploded = 0,
    nodDeg = 0,
    nodAnimate = false,
    wires = [],
    focusWire,
    anim = [],
    animKey,
  } = props;
  const { width, depth, height, top } = size;
  const shadow = useMemo(() => shadowFor({ width, depth, height, top }), [width, depth, height, top]);
  const head = useRef<THREE.Group>(null);
  const animated = useRef<Map<string, THREE.Group>>(new Map());
  const t0 = useRef(0);
  const { invalidate } = useThree();

  useEffect(() => {
    t0.current = performance.now();
  }, [animKey]);
  // What is set on each picture, such as the nod, is not a prop three.js sees: every change of the design draws one.
  useEffect(() => invalidate());

  useFrame(() => {
    const now = performance.now();
    if (head.current) {
      const deg = nodAnimate ? 20 * Math.sin(now / 350) : nodDeg;
      head.current.rotation.x = (deg * Math.PI) / 180;
    }
    for (const a of anim) {
      const g = animated.current.get(a.target);
      if (!g) continue;
      const k = Math.min(1, (now - t0.current) / a.ms);
      const e = 1 - Math.pow(1 - k, 3);
      if (a.kind === "slide" && Array.isArray(a.from)) g.position.set(a.from[0] * (1 - e), a.from[1] * (1 - e), a.from[2] * (1 - e));
      if (a.kind === "rotate" && typeof a.from === "number") g.rotation.x = ((a.from * (1 - e)) * Math.PI) / 180;
    }
    if (nodAnimate || anim.some((a) => now - t0.current < a.ms + (a.kind === "wire" ? Number(a.from) : 0) + 50)) invalidate();
  });

  const vis = (n: PieceName) => showPieces === "all" || showPieces.includes(n);
  const partVisible = (id: PartId) => showParts === "all" || (Array.isArray(showParts) && showParts.includes(id)) || highlight.includes(id);
  const byName = (n: PieceName) => pieces?.find((p) => p.name === n);
  const ex = exploded * 45;
  const display = placements.find((p) => p.partId === "ips-2.4-ili9341" || p.partId === "ips-2.4-st7789");
  /** The screen's frame sits in the front of whatever holds the screen, and moves with it. */
  const frame = byName("frame") && (
    <group position={[0, -ex, 0]}>
      {display && showParts === "none" && vis("frame") && !ghost && <Screen frame={byName("frame")!} display={display} show={props.screen} />}
      <PieceMesh piece={byName("frame")!} color={color} ghost={false} visible={vis("frame")} />
    </group>
  );

  const reg = (key: string) => (g: THREE.Group | null) => {
    if (g) animated.current.set(key, g);
    else animated.current.delete(key);
  };

  const partsIn = (piece: PieceName) =>
    placements
      .filter((p) => p.piece === piece && partVisible(p.partId))
      .map((p) => (
        <group key={p.partId} ref={reg(p.partId)}>
          <PartBox p={p} highlighted={highlight.includes(p.partId)} dim={highlight.length > 0 && !highlight.includes(p.partId)} />
        </group>
      ));

  const wireEnds = useMemo(
    () =>
      wireEndsOf(wires, placements).map((w) => ({ from: new THREE.Vector3(...w.from), to: new THREE.Vector3(...w.to), color: w.color, key: w.key })),
    [wires, placements],
  );

  return (
    <>
      <ambientLight intensity={0.1} />
      <directionalLight position={shadow.position} intensity={1.9} castShadow shadow-mapSize={[shadow.mapSize, shadow.mapSize]} shadow-bias={-0.0005} shadow-normalBias={shadow.normalBias}>
        <orthographicCamera attach="shadow-camera" args={[-shadow.half, shadow.half, shadow.half, -shadow.half, shadow.near, shadow.far]} />
      </directionalLight>
      <directionalLight position={[-150, 120, 80]} intensity={0.35} />
      <group position={[0, 0, 0]}>
        <group ref={reg("body")}>
          {byName("body") && <PieceMesh piece={byName("body")!} color={color} ghost={ghost} visible={vis("body")} />}
          {partsIn("body")}
          {!byName("head") && frame}
          {wireEnds.map((w, i) => (
            <Wire key={w.key} from={w.from} to={w.to} color={w.color} faint={focusWire !== undefined && focusWire !== i} draw={anim.find((a) => a.kind === "wire" && a.wire === i)} t0={t0} />
          ))}
        </group>
        <group position={[0, ex * 0.15, 0]} ref={reg("back")}>
          <group position={[0, ex, 0]}>{byName("back") && <PieceMesh piece={byName("back")!} color={color} ghost={ghost} visible={vis("back")} />}</group>
        </group>
        <group position={[ex * 0.6, 0, 0]} ref={reg("pin")}>
          {byName("pin") && <PieceMesh piece={byName("pin")!} color={color} ghost={false} visible={vis("pin")} />}
        </group>
        <group position={[0, 0, ex]} ref={reg("head")}>
          <group position={[0, 0, pivotZ]}>
            <group ref={head}>
              <group position={[0, 0, -pivotZ]}>
                {byName("head") && <PieceMesh piece={byName("head")!} color={color} ghost={ghost} visible={vis("head")} />}
                {byName("neck") && <PieceMesh piece={byName("neck")!} color={color} ghost={ghost} visible={vis("neck")} />}
                {partsIn("head")}
                {byName("head") && frame}
              </group>
            </group>
          </group>
        </group>
      </group>
      <mesh position={[0, 0, -0.2]} receiveShadow>
        <planeGeometry args={[4000, 4000]} />
        <shadowMaterial opacity={0.24} />
      </mesh>
    </>
  );
}

export function Viewer(props: ViewerProps) {
  const { size, camera = "iso", overlay = 0, onReady } = props;
  const center = useMemo(() => new THREE.Vector3(0, 0, size.top / 2), [size.top]);
  const radius = 0.5 * Math.hypot(size.width, size.depth, size.top);
  const dist = radius * 4;
  return (
    <Canvas
      // Drawn when something changes. Everything that moves on its own asks for its next picture with `invalidate`.
      frameloop="demand"
      shadows
      dpr={[1, 2]}
      gl={{ preserveDrawingBuffer: true, antialias: true }}
      camera={{ fov: 35, near: 1, far: 5000, position: [dist * 0.5, -dist * 0.7, dist * 0.5], up: [0, 0, 1] }}
      onCreated={({ gl, scene }) => {
        gl.toneMapping = THREE.NeutralToneMapping;
        // The room is made with Y up; here Z is.
        scene.environment = studioLight(gl);
        scene.environmentRotation.set(Math.PI / 2, 0, 0);
        scene.environmentIntensity = 0.62;
        onReady?.(gl.domElement);
      }}
      style={{ background: "transparent" }}
    >
      <Scene {...props} />
      <OrbitControls makeDefault enableDamping />
      <Coasting />
      <CameraRig view={camera} center={center} radius={radius} overlay={overlay} />
    </Canvas>
  );
}
