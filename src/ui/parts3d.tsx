"use client";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { RoundedBox } from "@react-three/drei";
import type { Placement, Vec3 } from "@/geometry/types";
import { getPart } from "@/catalog/parts";
import { BOARD, BUTTON, KIT_SCREEN, SCREEN } from "@/geometry/kit/layout";
import { visibleArea } from "@/geometry/styles";

/** Detailed, recognisable part models drawn inside their layout boxes (model units: mm, Z up, front is −Y). */

const M = {
  pcbBlue: new THREE.MeshPhysicalMaterial({ color: 0x1f4f8f, roughness: 0.45 }),
  pcbBlack: new THREE.MeshPhysicalMaterial({ color: 0x111317, roughness: 0.5 }),
  metal: new THREE.MeshPhysicalMaterial({ color: 0xc9ccd1, metalness: 1, roughness: 0.28 }),
  gold: new THREE.MeshPhysicalMaterial({ color: 0xd8b45a, metalness: 1, roughness: 0.3 }),
  servo: new THREE.MeshPhysicalMaterial({ color: 0x2f6fd6, roughness: 0.35, clearcoat: 0.2 }),
  white: new THREE.MeshPhysicalMaterial({ color: 0xf2f2f2, roughness: 0.4 }),
  black: new THREE.MeshPhysicalMaterial({ color: 0x15181b, roughness: 0.4 }),
  red: new THREE.MeshPhysicalMaterial({ color: 0xd93c2f, roughness: 0.4 }),
  plug: new THREE.MeshPhysicalMaterial({ color: 0x1a1a1a, roughness: 0.5 }),
};

const size = (p: Placement): Vec3 => [p.box.max[0] - p.box.min[0], p.box.max[1] - p.box.min[1], p.box.max[2] - p.box.min[2]];
const mid = (p: Placement): Vec3 => [(p.box.min[0] + p.box.max[0]) / 2, (p.box.min[1] + p.box.max[1]) / 2, (p.box.min[2] + p.box.max[2]) / 2];

function Board({ p }: { p: Placement }) {
  const [w, d, h] = size(p);
  const pcbZ = -h / 2 + 8.5 + 0.8;
  const pins = useMemo(() => {
    const out: Vec3[] = [];
    for (const sx of [-1, 1]) for (let k = 0; k < 22; k++) out.push([sx * (w / 2 - 1.3), -d / 2 + 6 + k * 2.54, -h / 2 + 4.25]);
    return out;
  }, [w, d, h]);
  return (
    <group>
      <mesh position={[0, 0, pcbZ]} material={M.pcbBlue} castShadow>
        <boxGeometry args={[w, d, 1.6]} />
      </mesh>
      <mesh position={[0, -d / 2 + 12, pcbZ + 2.4]} material={M.metal} castShadow>
        <boxGeometry args={[18, 20, 3.2]} />
      </mesh>
      {pins.map((q, i) => (
        <mesh key={i} position={q} material={M.gold}>
          <boxGeometry args={[0.64, 0.64, 8.5]} />
        </mesh>
      ))}
      {[-4.5, 4.5].map((x) => (
        <mesh key={x} position={[x, d / 2 - 3.5, pcbZ + 2]} material={M.metal}>
          <boxGeometry args={[8.9, 7.3, 3.2]} />
        </mesh>
      ))}
    </group>
  );
}

/** The board with one USB-C port, lying with its pins up and that port to the back. */
function BoardUp({ p }: { p: Placement }) {
  const [w, d, h] = size(p);
  const pcbZ = -h / 2 + BOARD.parts + BOARD.pcb / 2;
  const pins = useMemo(() => {
    const out: Vec3[] = [];
    for (const sx of [-1, 1]) for (let k = 0; k < BOARD.count; k++) out.push([sx * BOARD.row, d / 2 - BOARD.first - k * BOARD.pitch, h / 2 - BOARD.pins / 2]);
    return out;
  }, [d, h]);
  return (
    <group>
      <mesh position={[0, 0, pcbZ]} material={M.pcbBlack} castShadow>
        <boxGeometry args={[w, d, BOARD.pcb]} />
      </mesh>
      <mesh position={[0, -d / 2 + 13, pcbZ - 2.4]} material={M.metal}>
        <boxGeometry args={[18, 20, 3.2]} />
      </mesh>
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * BOARD.row, d / 2 - BOARD.first - 10.5 * BOARD.pitch, pcbZ + 2]} material={M.black}>
          <boxGeometry args={[2.5, BOARD.count * BOARD.pitch, 2.5]} />
        </mesh>
      ))}
      {pins.map((q, i) => (
        <mesh key={i} position={q} material={M.gold}>
          <boxGeometry args={[0.64, 0.64, BOARD.pins]} />
        </mesh>
      ))}
      <mesh position={[0, d / 2 - 3.2, pcbZ - 2.4]} material={M.metal}>
        <boxGeometry args={[9, 7.4, 3.2]} />
      </mesh>
    </group>
  );
}

/** The button on its own small board, with the socket for its cable at the back edge. */
function ButtonBoard({ p }: { p: Placement }) {
  const [w, d, h] = size(p);
  // The button's middle is nearer the front edge.
  const y = -d / 2 + BUTTON.front;
  return (
    <group>
      <mesh position={[0, 0, -h / 2 + BUTTON.pcb / 2]} material={M.pcbBlack} castShadow>
        <boxGeometry args={[w, d, BUTTON.pcb]} />
      </mesh>
      <mesh position={[0, y, -h / 2 + 5.5]} material={M.black}>
        <boxGeometry args={[12, 12, 8]} />
      </mesh>
      <mesh position={[0, y, h / 2 - 2.2]} rotation={[Math.PI / 2, 0, 0]} material={M.red}>
        <cylinderGeometry args={[BUTTON.capR, BUTTON.capR, 4.4, 32]} />
      </mesh>
      <mesh position={[0, d / 2 - 3.5, -h / 2 + BUTTON.pcb + 2.4]} material={M.white}>
        <boxGeometry args={[8, 7, 4.8]} />
      </mesh>
    </group>
  );
}

function Display({ p, face }: { p: Placement; face?: THREE.Texture }) {
  const [w, d, h] = size(p);
  return (
    <group>
      <mesh material={M.pcbBlack} castShadow>
        <boxGeometry args={[w, d * 0.4, h]} />
      </mesh>
      <mesh position={[0, -d * 0.2 - 0.05, 2]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[w * 0.82, h * 0.48]} />
        {face ? <meshStandardMaterial map={face} emissive={0xffffff} emissiveMap={face} emissiveIntensity={1} /> : <meshStandardMaterial color={0x06090a} />}
      </mesh>
      {[0, 1, 2, 3].map((k) => (
        <mesh key={k} position={[-3.8 + k * 2.54, d * 0.3, h / 2 - 2]} material={M.gold}>
          <boxGeometry args={[0.64, 6, 0.64]} />
        </mesh>
      ))}
    </group>
  );
}

/** The 2.4" colour screen: a dark board with its glass face over the visible area, header pins down the left edge, or a socket near the right one. */
function ColourScreen({ p, face }: { p: Placement; face?: THREE.Texture }) {
  const [w, d, h] = size(p);
  const v = visibleArea(getPart(p.partId));
  return (
    <group>
      <mesh material={M.pcbBlack} castShadow>
        <boxGeometry args={[w, d, h]} />
      </mesh>
      <mesh position={[v.offX, -d / 2 - 0.05, v.offY]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[v.w, v.h]} />
        {face ? <meshStandardMaterial map={face} emissive={0xffffff} emissiveMap={face} emissiveIntensity={1} /> : <meshStandardMaterial color={0x06090a} roughness={0.15} />}
      </mesh>
      {p.partId === KIT_SCREEN && (
        <mesh position={[SCREEN.socketX[0] + 4, d / 2 + 3, 0]} material={M.white}>
          <boxGeometry args={[8, 6, 2 * SCREEN.socketZ]} />
        </mesh>
      )}
      {p.partId !== KIT_SCREEN && Array.from({ length: 8 }, (_, k) => (
        <mesh key={k} position={[-w / 2 + 1.3, d / 2 + 3, (k - 3.5) * 2.54]} material={M.gold}>
          <boxGeometry args={[0.64, 6, 0.64]} />
        </mesh>
      ))}
    </group>
  );
}

function Servo({ p }: { p: Placement }) {
  const [w, d, h] = size(p);
  // Case length runs along Y (tabs at both ends), shaft points +X toward the neck.
  const caseD = d - 9.4;
  return (
    <group>
      <mesh position={[0, -d / 2 + 4.7 + caseD / 2, 0]} material={M.servo} castShadow>
        <boxGeometry args={[w, caseD, h]} />
      </mesh>
      <mesh position={[w / 2 - 6.8, 0, 0]} material={M.servo}>
        <boxGeometry args={[2.5, d, h]} />
      </mesh>
      <mesh position={[w / 2 + 0.6, d / 2 - 4.7 - 5.9, 0]} rotation={[0, 0, Math.PI / 2]} material={M.white}>
        <cylinderGeometry args={[3.5, 3.5, 2.4, 24]} />
      </mesh>
      <mesh position={[w / 2 + 0.6, d / 2 - 4.7 - 5.9 - 8, 0]} material={M.white}>
        <boxGeometry args={[1.6, 16, 4]} />
      </mesh>
    </group>
  );
}

function Buzzer({ p }: { p: Placement }) {
  const [w, , h] = size(p);
  return (
    <mesh rotation={[0, 0, Math.PI / 2]} material={M.black} castShadow>
      <cylinderGeometry args={[h / 2, h / 2, w, 32]} />
    </mesh>
  );
}

function Button({ p }: { p: Placement }) {
  const [w, d, h] = size(p);
  return (
    <group>
      <mesh position={[0, 0, -h / 2 + 1.75]} material={M.black} castShadow>
        <boxGeometry args={[w, d, 3.5]} />
      </mesh>
      <mesh position={[0, 0, h / 2 - 1.9]} rotation={[Math.PI / 2, 0, 0]} material={M.red}>
        <cylinderGeometry args={[3.5, 3.5, 3.8, 24]} />
      </mesh>
    </group>
  );
}

export function PartModel({ placement, faceTexture }: { placement: Placement; faceTexture?: THREE.Texture }) {
  const c = mid(placement);
  let body: React.ReactNode = null;
  switch (placement.partId) {
    case "esp32s3-waveshare":
      body = <BoardUp p={placement} />;
      break;
    case "esp32s3-devkitc1":
      body = <Board p={placement} />;
      break;
    case "oled-1.3-sh1106":
    case "ips-1.69-st7789":
      body = <Display p={placement} face={faceTexture} />;
      break;
    case "ips-2.4-ili9341":
    case "ips-2.4-st7789":
      body = <ColourScreen p={placement} face={faceTexture} />;
      break;
    case "speaker-28mm":
      body = <Buzzer p={placement} />;
      break;
    case "amp-max98357a":
    case "mic-inmp441": {
      const [w, d, h] = size(placement);
      body = (
        <mesh material={M.black} castShadow>
          <boxGeometry args={[w, d, h]} />
        </mesh>
      );
      break;
    }
    case "servo-sg90":
      body = <Servo p={placement} />;
      break;
    case "buzzer-ps1240":
    case "buzzer-passive-12mm":
      body = <Buzzer p={placement} />;
      break;
    case "button-adafruit-4431":
      body = <ButtonBoard p={placement} />;
      break;
    case "button-tact-12mm":
      body = <Button p={placement} />;
      break;
    default:
      return null;
  }
  return <group position={c}>{body}</group>;
}

const WIRE_HEX: Record<string, number> = { red: 0xd63b33, black: 0x1a1a1a, blue: 0x2f6fd6, yellow: 0xe8c547, orange: 0xe27b2c, green: 0x3aa36b };

/** A jumper wire: a soft curve between two points with a plug housing at each end. */
export function Wire({ from, to, color }: { from: Vec3; to: Vec3; color: string }) {
  // Keyed on the coordinate values, not array identity, so a re-render with equal points keeps the same tube.
  const key = `${from.join(",")}|${to.join(",")}`;
  const geo = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const m1 = a.clone().lerp(b, 0.35);
    const m2 = a.clone().lerp(b, 0.7);
    m1.z = Math.min(m1.z, b.z) - 4;
    m2.z = b.z - 6;
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, m1, m2, b]), 48, 0.6, 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => () => geo.dispose(), [geo]);
  const hex = WIRE_HEX[color] ?? 0xe27b2c;
  return (
    <group>
      <mesh geometry={geo}>
        <meshPhysicalMaterial color={hex} roughness={0.45} clearcoat={0.4} />
      </mesh>
      {[from, to].map((q, i) => (
        <mesh key={i} position={q} material={M.plug}>
          <boxGeometry args={[2.5, 2.5, 4]} />
        </mesh>
      ))}
    </group>
  );
}

export { RoundedBox };
