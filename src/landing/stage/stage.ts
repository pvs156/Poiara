/** The bot in its 3D printer, and everything it can do on the landing page. Browser only. Millimetres, Y up, front +Z. */
import * as THREE from "three";
import { signatureOf } from "./settled";
import type { PartId, StyleId } from "@/model/ids";
import type { InsideMesh, LandingMesh } from "../meshData";
import { plastic, screenPicture, sketchLines, spot, studioLight, type Mood } from "./materials";
import { buildPrinter, usbCable } from "./printer";
import { buildRobot, dropRobot, fromFile, openRobot, type Look, type Robot, type RobotData } from "./robot";
import { clamp, clockText, smooth, spun, TAU } from "./util";

export type Show = {
  style: StyleId;
  color: string;
  face: boolean;
  clock: boolean;
  nod: boolean;
  button: boolean;
  /** The parts in the design, for the view with the bot apart. */
  parts: PartId[];
  /** Minutes since midnight on its clock; null for the real time. */
  min: number | null;
  /** 0..1 while the software goes on. */
  progress: number | null;
  /** How many of the screen's wires are in. */
  wired: number;
  /** Only the printed pieces. */
  bare: boolean;
  /** Cut open: the wires that are in (`part-pin`), or null for all of them. */
  strands: string[] | null;
  /** Cut open: the part the talk is about. The other wires fade. */
  about: PartId | null;
  /** Cut open: the wires in hand (`part-pin`). All the others fade. Null: go by `about`. */
  hot: string[] | null;
  /** The parts that are lit up: those in hand. */
  lit: PartId[];
  /** The hinge's pin shows, with the half that was cut away as a pale ghost round it. */
  hinge: boolean;
  /** Plugged in: its cable is there and its screen is lit. */
  power: boolean;
};
/** Something that comes into its place: a part, the head, the back or the hinge's pin. `from`: where it starts, in mm, in the CAD's axes. */
export type Slide = { target: PartId | "head" | "back" | "pin"; from: [number, number, number]; ms: number };
export type View = { dist: number; y: number; x: number; oy: number; tilt: number; yaw: number; night: number };
/** What a line on the page can point at. */
export type Spot = "screen" | "face" | "head" | "neck" | "button" | "body" | "board" | "servo" | "sound" | "power";
export type StillOptions = { w: number; h: number; view: Partial<View>; min: number; shots?: number; happy?: boolean; msg?: string };

export type StageOptions = {
  /** Fetches the printed pieces of a body. */
  load: (style: StyleId) => Promise<LandingMesh>;
  /** Fetches a body cut open. Without it, `open` does nothing. */
  loadInside?: (style: StyleId) => Promise<InsideMesh>;
  /** Where a drag turns the bot. */
  grab?: HTMLElement;
  /** The bot was pressed while it showed a message. */
  onDismiss?: () => void;
  /** Nothing of the stage is on screen: don't draw. */
  paused?: () => boolean;
  /** The person asked for less motion. */
  still: boolean;
};

const LAMPS: [number, number][] = [[0, 0], [62, 26], [-62, -22], [24, -60], [-26, 58]];
/** Higher than anything: nothing is cut off. */
const ALL = 1e5;
const NEVER = -9e9;
const WHITE = new THREE.Color("#fff");
const LIT = new THREE.Color("#ffe9c9");
const SOUND: PartId[] = ["buzzer-ps1240", "buzzer-passive-12mm", "speaker-28mm"];

export type Stage = ReturnType<typeof createStage>;

export function createStage(canvas: HTMLCanvasElement, opts: StageOptions) {
  const { still } = opts;
  const gone = new AbortController();
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  gl.setPixelRatio(Math.min(2, devicePixelRatio));
  gl.localClippingEnabled = true;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFShadowMap;
  gl.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(22, 1, 20, 5000);
  scene.environment = studioLight(gl);
  scene.environmentIntensity = 0.62;

  // One softbox is five small lights: their shadows overlap into one with a soft edge.
  const key = new THREE.Group();
  scene.add(key);
  const lamps = LAMPS.map(([x, y]) => {
    const l = new THREE.DirectionalLight("#fff4e6", 0.42);
    l.position.set(-260 + x, 520 + y, 330 - x * 0.7);
    l.castShadow = true;
    l.shadow.mapSize.set(1024, 1024);
    l.shadow.radius = 9;
    l.shadow.bias = -0.0008;
    l.shadow.normalBias = 0.9;
    Object.assign(l.shadow.camera, { left: -240, right: 280, top: 320, bottom: -240, near: 60, far: 1200 });
    key.add(l, l.target);
    return l;
  });
  const rim = new THREE.DirectionalLight("#fff", 0.7);
  rim.position.set(320, 260, -420);
  scene.add(rim);

  const flat = (w: number, h: number, m: THREE.Material, y: number) => {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    o.rotation.x = -Math.PI / 2;
    o.position.y = y;
    return o;
  };
  const floorMat = new THREE.ShadowMaterial({ opacity: 0.2 });
  const floor = flat(5000, 5000, floorMat, 0);
  floor.receiveShadow = true;
  const blobMat = new THREE.MeshBasicMaterial({ map: spot([[0, "rgba(0,0,0,.62)"], [0.45, "rgba(0,0,0,.3)"], [1, "rgba(0,0,0,0)"]], 20), transparent: true, depthWrite: false, color: "#000" });
  const blob = flat(1, 1, blobMat, 0.15);
  const poolMat = new THREE.MeshBasicMaterial({ map: spot([[0, "rgba(255,255,255,.5)"], [1, "rgba(255,255,255,0)"]]), transparent: true, depthWrite: false, toneMapped: false });
  const pool = flat(900, 760, poolMat, 0.05);
  const rig = new THREE.Group();
  const cable = usbCable();
  const printer = buildPrinter();
  rig.add(blob, cable);
  scene.add(floor, pool, rig, printer.root);

  const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), ALL);
  const cutAt = { value: ALL };
  const shell = plastic("#e5472b", cutAt);
  const door = new THREE.Plane(new THREE.Vector3(-1, 0, 0), ALL);
  const section = plastic("#e5472b", cutAt);
  const slice = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  const ghost = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.13, depthWrite: false, roughness: 0.6 });
  const screen = screenPicture();
  const look: Look = { shell, section, slice, sketch: sketchLines(), face: new THREE.MeshBasicMaterial({ map: screen.texture, transparent: true, toneMapped: false, depthWrite: false }) };

  const show: Show = { style: "rounded-cube", color: "#e5472b", face: true, clock: true, nod: true, button: false, parts: [], min: null, progress: null, wired: 8, bare: false, strands: null, about: null, hot: null, lit: [], hinge: false, power: true };
  const now0 = performance.now();
  const act = {
    nodAt: NEVER, happyTo: 0, msg: "", msgTo: 0, wake: 0, apart: 0, apartTo: 0, open: 0, openTo: 0, look: 0, lookY: 0, eye: [0, 0] as [number, number], eyeTo: 0,
    pressAt: NEVER, turn: 0, speed: 0, button: 0, squash: NEVER, armY: 210,
    /** Printing: when it began and how long it takes. */
    printAt: NEVER, printMs: 1, wasPrinting: false,
    /** Drawn and printed by the scroll instead of by time. */
    manual: null as { draw: number; cut: number } | null,
    slides: [] as Slide[], slideAt: NEVER, litAt: NEVER,
    sketching: false, sketchAt: 0, sketchMs: 1, empty: true, bed: 1, bedTo: 1, gantry: 0, gantryTo: 0,
  };
  type Act = typeof act;
  const V: View = { dist: 760, y: 66, x: 0, oy: 0, tilt: 0.13, yaw: -0.3, night: 0 };
  const to: View = { ...V };
  const tint = new THREE.Color(show.color);
  const hooks: ((t: number) => void)[] = [];
  let W = 1;
  let H = 1;
  let before = now0;
  let bot: Robot | null = null;
  let frames = 0;
  /** What the canvas holds (`signatureOf`), or null when it has to be drawn again. */
  let drawnAs: number | null = null;
  let ended = false;

  // ---------- the printed pieces, fetched once for each body ----------
  const files = new Map<StyleId, Promise<LandingMesh>>();
  const file = (style: StyleId): Promise<LandingMesh> => {
    const had = files.get(style);
    if (had) return had;
    const f = opts.load(style);
    files.set(style, f);
    f.catch(() => files.delete(style)); // the next look at this body tries again
    return f;
  };
  /** A design's own bot, once it has been given one: from then on no body is fetched. */
  let own = false;
  function put(data: RobotData) {
    if (bot) {
      rig.remove(bot.root);
      dropRobot(bot, look);
    }
    bot = buildRobot(data, look);
    rig.add(bot.root);
    bot.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (const m of [o.material].flat() as THREE.Material[]) {
        if (m === look.sketch) continue;
        m.clippingPlanes = m === shell ? [cut, door] : [cut];
        m.clipShadows = true;
      }
    });
    section.clippingPlanes = slice.clippingPlanes = [cut];
    if (act.openTo) cutOpen();
    printer.post.scale.y = (bot.top + 68) / 250;
    printer.post.position.y = (bot.top + 68) / 2 - 7;
  }
  /** Fetches the open bot for the body on show, once. */
  function cutOpen(): void {
    const r = bot;
    if (!r || r.opened || own || !opts.loadInside) return;
    opts.loadInside(r.style).then((d) => { if (!ended && bot === r && !r.opened) openRobot(r, d, look); }).catch(() => {});
  }
  /** Shows the body the design has. Until its pieces are here, the last one stays. */
  async function dress(): Promise<void> {
    const style = show.style;
    if (own || bot?.style === style) return;
    const data = await file(style);
    if (ended || own || show.style !== style || bot?.style === style) return;
    const first = !bot;
    put(fromFile(data));
    if (!first) act.squash = performance.now();
  }

  // ---------- one moment ----------
  function printing(r: Robot, now: number, dt: number) {
    const m = act.manual;
    const p = m ? m.cut : (now - act.printAt) / act.printMs;
    const on = m ? p > 0 && p < 1 : p >= 0 && p < 1;
    const none = m ? p <= 0 : act.empty;
    const h = none ? -1 : on ? p * r.top + 0.3 : ALL;
    const ease = (rate: number) => (dt && !still ? 1 - Math.exp(-dt * rate) : 1);
    cut.constant = cutAt.value = h;
    if (act.wasPrinting && !on) {
      act.wasPrinting = false;
      act.squash = now;
      act.gantryTo = 0;
    }
    if (on) {
      act.wasPrinting = true;
      act.gantryTo = 1;
    }
    act.bed += (act.bedTo - act.bed) * ease(6);
    act.gantry += (act.gantryTo - act.gantry) * ease(on ? 11 : 3);
    act.armY += ((on ? h : 235) - act.armY) * (on ? ease(26) : ease(5));
    printer.bed.visible = act.bed > 0.01;
    printer.bed.scale.set(act.bed || 1e-4, 1, act.bed || 1e-4);
    floor.position.y = -7.2 * act.bed;
    pool.position.y = floor.position.y + 0.05;
    printer.gantry.visible = act.gantry > 0.01;
    printer.gantry.position.y = (1 - smooth(clamp(act.gantry))) * 460;
    printer.arm.position.y = act.armY;
    printer.tool.position.x = on ? Math.sin(now / 95) * 44 : printer.tool.position.x * 0.96;
    printer.root.rotation.y = rig.rotation.y;

    const drawn = m ? m.draw : clamp((now - act.sketchAt) / act.sketchMs);
    const lines = (m ? drawn > 0 : act.sketching) && (none || on);
    if (!m && !none && !on) act.sketching = false;
    for (const g of r.sketches) g.visible = lines;
    look.sketch.uniforms.lo.value = none ? -1 : h;
    look.sketch.uniforms.hi.value = drawn >= 1 ? 400 : drawn * (r.top + 12);
    blob.visible = !none;
    cable.visible = show.power && !on && !none && act.apart < 0.02 && !show.bare;
  }

  function pose(r: Robot, now: number) {
    const e = smooth(clamp(act.apart));
    const nod = (now - act.nodAt) / 1000;
    const breath = still || e > 0.02 || act.open > 0.005 ? 0 : Math.sin(now / 900) * 0.35;
    r.body.position.y = r.rise.body * e;
    r.pivot.position.y = r.pivotY + r.rise.head * e + (r.nods ? breath : 0);
    r.neck.position.y = -r.pivotY + (r.rise.neck - r.rise.head) * e;
    r.front.position.z = r.forward * e;
    slideIn(r, now);
    // Cut open: a knife goes through the shell from the side, and what it leaves is the real half with its real walls.
    const k = r.opened ? smooth(clamp(act.open)) : 0;
    const cutOpen = k > 0.985;
    door.normal.set(-1, 0, 0);
    door.constant = k > 0.005 ? r.box.max.x + 2 + (r.opened!.cutX - r.box.max.x - 2) * k : ALL;
    door.applyMatrix4(rig.matrixWorld);
    const ghosts = show.hinge && cutOpen;
    for (const m of r.shells) {
      if (m.material !== shell && m.material !== ghost) continue;
      m.material = ghosts ? ghost : shell;
      m.castShadow = !ghosts;
      m.visible = ghosts || !cutOpen;
    }
    for (const m of r.opened?.pieces ?? []) m.visible = cutOpen;
    // With the back still off, there is something to see behind it.
    const backOff = act.slides.some((s) => s.target === "back" && now < act.slideAt + s.ms);
    for (const s of r.opened?.strands ?? []) {
      s.mesh.visible = (k > 0.005 || backOff) && show.parts.includes(s.partId) && (!show.strands || show.strands.includes(s.key));
      const faint = show.hot ? !show.hot.includes(s.key) : !!show.about && show.about !== s.partId;
      for (const m of s.plastic) {
        if (m.transparent !== faint) m.needsUpdate = true; // see-through or not is compiled in
        m.transparent = faint;
        m.opacity = faint ? 0.16 : 1;
      }
    }
    const open = (e > 0.02 || k > 0.005 || backOff) && !show.bare;
    r.inside.visible = r.inHead.visible = r.panel.visible = open;
    r.pin.visible = show.hinge;
    // Only the printed pieces: the screen is still in its bag.
    r.display.visible = !show.bare && (!r.screenId || !k || show.parts.includes(r.screenId));
    // It pulses until it has been seen, and then stays lit.
    const lit = (now - act.litAt) / 420;
    const glow = still || lit > TAU * 2 ? 0.16 : 0.16 + 0.09 * Math.sin(lit);
    for (const [id, all] of r.lit) for (const m of all) m.emissive.copy(LIT).multiplyScalar(show.lit.includes(id) ? glow : 0);
    for (const [id, o] of r.parts) o.visible = SOUND.includes(id) ? show.parts.some((x) => SOUND.includes(x)) : show.parts.includes(id);
    const nodding = r.nods && show.nod && nod >= 0 && nod < 1.5 && !still ? Math.sin(nod * 8.6) * 0.2 * Math.pow(1 - nod / 1.5, 1.2) : 0;
    r.pivot.rotation.x = r.nods ? nodding - act.lookY * 0.05 : 0;

    const pr = (now - act.pressAt) / 1000;
    const down = pr >= 0 && pr < 0.35 ? Math.sin((pr / 0.35) * Math.PI) * 2.4 : 0;
    if (r.cap) r.cap.position.y = (1 - act.button) * -9 - down;
    // Its wall is cut away: so is a button in it.
    const held = k < 0.005 || r.capAt[0] < r.opened!.cutX + 8;
    if (r.cap) r.cap.visible = act.button > 0.02 && held && !show.bare;
    if (r.plug) r.plug.visible = !show.button && held;

    const q = (now - act.squash) / 620;
    const s = q >= 0 && q < 1 && !still ? Math.sin(q * TAU * 1.25) * 0.075 * (1 - q) : 0;
    r.root.scale.set(1 - s * 0.6, 1 + s, 1 - s * 0.6);
    blob.scale.set((r.box.max.x - r.box.min.x) * 1.36, (r.box.max.z - r.box.min.z) * 1.44, 1);
    blobMat.opacity = 0.95 - 0.35 * e;
    r.wires.visible = e > 0.12 && !show.bare && show.wired > 0;
    if (r.wires.visible) r.drawWires(show.wired, (r.nods ? r.rise.head : r.rise.body) * e, r.forward * e);
    rig.updateMatrixWorld(true);
  }

  /** Whatever is on its way to its place. */
  function slideIn(r: Robot, now: number) {
    const left = (target: Slide["target"], axis: 0 | 1 | 2) =>
      act.slides.reduce((sum, s) => (s.target === target ? sum + s.from[axis] * (1 - smooth(clamp((now - act.slideAt) / s.ms))) : sum), 0);
    const put = (o: THREE.Object3D, target: Slide["target"], home?: THREE.Vector3) =>
      o.position.set((home?.x ?? 0) + left(target, 0), (home?.y ?? 0) + left(target, 2), (home?.z ?? 0) - left(target, 1));
    put(r.back, "back");
    put(r.pin, "pin");
    if (r.screenId) put(r.display, r.screenId);
    for (const [id, o] of r.parts) put(o, id, o.userData.home as THREE.Vector3);
    r.pivot.position.x = left("head", 0);
    r.pivot.position.y += left("head", 2);
    r.pivot.position.z = -left("head", 1);
  }

  function mood(now: number, dt: number): Mood {
    const t = now / 1000;
    const glance = t % 6.1;
    const free = now > act.eyeTo;
    const x = free ? (still ? 0 : glance > 2.4 && glance < 3.4 ? -0.8 : glance > 3.4 && glance < 4.3 ? 0.8 : 0) : act.eye[0];
    const k = 1 - Math.exp(-dt * 16);
    act.look += (x - act.look) * k;
    act.lookY += ((free ? 0 : act.eye[1]) - act.lookY) * k;
    const d = new Date();
    const blink = t % 3.7;
    const open = now < act.wake + 420 ? smooth(clamp((now - act.wake) / 420)) : still ? 1 : blink > 3.55 ? Math.abs((blink - 3.625) / 0.075) : 1;
    return {
      off: now <= act.wake || !show.power,
      face: show.face,
      time: show.clock || !show.face ? clockText(show.min ?? d.getHours() * 60 + d.getMinutes()) : "",
      msg: now < act.msgTo ? act.msg : "",
      happy: now < act.happyTo,
      open: clamp(open, 0.06, 1),
      look: act.look,
      lookY: act.lookY,
      progress: show.progress,
    };
  }

  function shoot(v: View, w: number, h: number) {
    cam.aspect = w / h;
    cam.position.set(0, v.y + Math.sin(v.tilt) * v.dist, Math.cos(v.tilt) * v.dist);
    cam.lookAt(0, v.y, 0);
    cam.setViewOffset(w, h, -v.x * w, -v.oy * h, w, h);
    cam.updateProjectionMatrix();
  }
  function light(night: number, r: Robot) {
    for (const l of lamps) {
      l.intensity = (level ? 0.42 * lamps.length : 0.42) * (1 - night * 0.86);
      l.color.set(night > 0.5 ? "#e6e6ff" : "#fff4e6");
    }
    scene.environmentIntensity = 0.62 * (1 - night * 0.83);
    rim.intensity = 0.7 + night * 0.5;
    rim.color.set(night > 0.5 ? "#c9d2ff" : "#fff");
    r.glow.intensity = night * 1500;
    poolMat.opacity = (1 - night) * 0.3;
    floorMat.opacity = 0.34 + night * 0.1;
  }

  /**
   * A computer without a graphics chip draws this slowly, and a page that only draws can't be clicked. After a run of
   * slow frames the picture gets simpler: one shadow and fewer dots first, then fewer dots still, and pauses
   * three times as long as a picture takes, so most of the time is left for the page.
   */
  let level = 0;
  let slow = 0;
  let rest = 0;
  function oneLamp() {
    lamps.forEach((l, i) => {
      l.castShadow = i === 0;
      l.visible = i === 0;
    });
  }
  function keepUp(ms: number) {
    // One long gap is a tab that was away or a page that was busy. Three in a row are a computer that can't keep up.
    slow = ms > 55 ? slow + (ms > 250 ? 2 : 1) : Math.max(0, slow - 1);
    if (slow < 6 || level === 2) return;
    slow = 0;
    level++;
    gl.setPixelRatio(level === 1 ? 1 : 0.6);
    W = 0; // sizes the canvas again
    oneLamp();
  }

  let raf = 0;
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    if (now < rest) return;
    const took = now - before;
    const dt = clamp(took / 1000, 0, level === 2 ? 0.4 : 0.05);
    const ease = (rate: number) => (still ? 1 : 1 - Math.exp(-dt * rate));
    before = now;
    if (opts.paused?.()) return;
    keepUp(took);
    if (level === 2) rest = now + clamp((now - Math.max(rest, now - took)) * 3, 90, 9000);
    for (const q of Object.keys(to) as (keyof View)[]) V[q] += (to[q] - V[q]) * ease(4.6);
    act.apart += (act.apartTo - act.apart) * ease(4.2);
    act.button += ((show.button ? 1 : 0) - act.button) * ease(9);
    act.open += (act.openTo - act.open) * ease(3.4);
    if (Math.abs(act.openTo - act.open) < 0.004) act.open = act.openTo;
    shell.color.lerp(tint, ease(7));
    section.color.copy(shell.color);
    ghost.color.copy(shell.color);
    slice.color.copy(shell.color).lerp(WHITE, 0.5);
    slice.emissive.copy(slice.color);
    slice.emissiveIntensity = 0.45;
    if (!drag) {
      Object.assign(act, spun(act.turn, act.speed, dt));
    }
    rig.rotation.y = V.yaw + act.turn;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (bot && w && h) {
      printing(bot, now, dt);
      pose(bot, now);
      screen.draw(mood(now, dt));
      light(V.night, bot);
      if (w !== W || h !== H) {
        W = w;
        H = h;
        gl.setSize(w, h, false);
        drawnAs = null;
      }
      shoot(V, w, h);
      // Nothing moved: the picture on the canvas stays. It saves a phone's battery while a guide is open for hours.
      const next = signatureOf(scene, cam, [cut.constant, door.constant]);
      if (next !== drawnAs) {
        gl.render(scene, cam);
        drawnAs = next;
        frames++;
      }
    }
    for (const f of [...hooks]) f(now);
  }

  // ---------- turning it by hand ----------
  let drag: { x: number; from: number } | null = null;
  const on = { signal: gone.signal };
  (opts.grab ?? canvas).addEventListener("pointerdown", (e) => (drag = { x: e.clientX, from: e.clientX }), on);
  window.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const d = (e.clientX - drag.x) * 0.0075;
    drag.x = e.clientX;
    act.turn += d;
    act.speed = d;
  }, on);
  window.addEventListener("pointerup", (e) => {
    if (drag && Math.abs(e.clientX - drag.from) < 4) api.press();
    drag = null;
  }, on);
  window.addEventListener("pointercancel", () => (drag = null), on);

  /** A point on the bot, in the axes of the group that carries it. */
  function anchor(r: Robot, what: Spot | PartId): [THREE.Object3D, number, number, number] {
    const { min, max } = r.box;
    const [sx, sy, sz] = r.screenAt;
    const upper = r.nods ? r.head : r.body;
    const part = (id: PartId, y: number): [THREE.Object3D, number, number, number] => (r.parts.has(id) ? [r.parts.get(id)!, 0, y, 0] : [r.body, max.x * 0.8, 20, max.z * 0.6]);
    switch (what) {
      case "screen": return [r.front, sx + 34, sy + 20, sz];
      case "face": return [r.front, sx - 24, sy - 25, sz];
      case "head": return [upper, min.x * 0.7, sy + 34, max.z * 0.55];
      case "neck": return r.nods ? [r.neck, 12, r.pivotY + 16, 9] : [r.body, max.x * 0.7, 30, max.z * 0.7];
      case "button": return [r.cap?.parent ?? upper, ...r.capAt];
      case "body": return [r.body, min.x * 0.7, 26, max.z * 0.86];
      case "board": return part(r.parts.has("esp32s3-waveshare") ? "esp32s3-waveshare" : "esp32s3-devkitc1", 2);
      case "servo": return part("servo-sg90", 5);
      case "power": return part("power-hub", 7);
      case "sound": return part(SOUND.find((id) => r.parts.has(id)) ?? "buzzer-ps1240", 5);
      default: return what === r.screenId ? anchor(r, "screen") : part(what, 2);
    }
  }

  const api = {
    show,
    /** Frames drawn so far: it stands still while the stage is covered. */
    get frames() { return frames; },
    view: (v: Partial<View>) => void Object.assign(to, v),
    jump(v: Partial<View>) {
      Object.assign(to, v);
      Object.assign(V, v);
    },
    explode: (k: number) => void (act.apartTo = k),
    get apart() { return act.apart; },
    /** Cuts the bot open (1) or closes it (0). */
    open(k: number) {
      act.openTo = k;
      if (k) cutOpen();
    },
    /** How far it is open; 0 while the open bot is still being fetched. */
    get opened() { return bot?.opened ? act.open : 0; },
    onFrame: (f: (t: number) => void) => void hooks.push(f),
    /** Changes what is shown. The promise is done when the right body is on screen; it fails when that can't be fetched. */
    set(p: Partial<Show>): Promise<void> {
      if (p.lit && String(p.lit) !== String(show.lit)) act.litAt = performance.now();
      Object.assign(show, p);
      tint.set(show.color);
      const done = dress();
      done.catch(() => {});
      return done;
    },
    /** Shows a design's own bot. */
    wear(data: RobotData) {
      own = true;
      if (bot?.id === data.id) return;
      put(data);
    },
    /** Takes the design's own bot off again: another design is open, and its body is the plain one until it is made. */
    shed() {
      if (!own) return;
      own = false;
      if (bot) {
        rig.remove(bot.root);
        dropRobot(bot, look);
        bot = null;
      }
      dress().catch(() => {});
    },
    /** The bot on show cut open, once its wires have been planned. */
    fill: (data: InsideMesh) => void (bot && openRobot(bot, data, look)),
    /** Sends these from where they start to their places; none: everything is in its place. */
    slide(slides: Slide[]) {
      act.slides = still ? [] : slides;
      act.slideAt = performance.now();
    },
    /** The picture as it is now, on `ground`, as an image no wider than `w`. Null once the stage has ended. */
    still: (ground: string, w = 960): Promise<string | null> =>
      new Promise((done) => {
        // Right after a frame: that is when the canvas still holds it.
        const once = () => {
          hooks.splice(hooks.indexOf(once), 1);
          const c = document.createElement("canvas");
          c.width = Math.min(w, canvas.width);
          c.height = Math.round((canvas.height * c.width) / Math.max(1, canvas.width));
          const g = c.getContext("2d");
          if (!g || !c.height) return done(null);
          g.fillStyle = ground;
          g.fillRect(0, 0, c.width, c.height);
          g.drawImage(canvas, 0, 0, c.width, c.height);
          done(c.toDataURL("image/jpeg", 0.86));
        };
        hooks.push(once);
        drawnAs = null;
      }),
    pop: () => void (act.squash = performance.now()),
    nod: () => void (act.nodAt = performance.now()),
    joy: (ms = 1400) => void (act.happyTo = performance.now() + ms),
    look(x: number, y: number, ms = 900) {
      act.eye = [x, y];
      act.eyeTo = performance.now() + ms;
    },
    say(text: string, ms = 3600) {
      act.msg = text;
      act.msgTo = act.happyTo = performance.now() + ms;
      if (show.nod) api.nod();
    },
    hush: () => void (act.msgTo = act.happyTo = 0),
    clear: () => void (act.empty = true),
    sketch(ms = 1400) {
      act.empty = act.sketching = true;
      act.sketchAt = performance.now();
      act.sketchMs = ms;
    },
    print(ms = 3000) {
      act.empty = false;
      if (still) return;
      act.printAt = performance.now();
      act.printMs = ms;
      act.wake = act.printAt + ms + 120;
      act.armY = 0;
    },
    stopPrint() {
      act.empty = false;
      act.printAt = NEVER;
      act.wake = 0;
    },
    get printing() { return performance.now() - act.printAt < act.printMs; },
    /** Millimetres printed so far. */
    get mm() { return Math.min(bot?.top ?? 0, Math.round(((performance.now() - act.printAt) / act.printMs) * (bot?.top ?? 0))); },
    /** Drawn and printed as far as this (0..1 each), until `free`. */
    grow(draw: number, cutTo: number) {
      act.manual = { draw, cut: cutTo };
      act.empty = false;
      act.printAt = NEVER;
    },
    free: () => void (act.manual = null),
    ink: ([r, g, b]: number[]) => void (look.sketch.uniforms.ink.value as THREE.Color).setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace),
    bed: (shown: boolean) => void (act.bedTo = shown ? 1 : 0),
    sleep: () => void (act.wake = Infinity),
    wake: () => void (act.wake = performance.now()),
    press() {
      const n = performance.now();
      if (show.button) act.pressAt = n;
      if (n < act.msgTo) {
        act.msgTo = n + 120;
        api.joy(1500);
        opts.onDismiss?.();
      } else {
        api.joy();
        if (show.nod && bot?.nods) api.nod();
        else api.pop();
      }
    },
    /** Where a point on the bot is in the window. */
    at(what: Spot | PartId): { x: number; y: number } | null {
      if (!bot) return null;
      const [o, x, y, z] = anchor(bot, what);
      const v = o.localToWorld(new THREE.Vector3(x, y, z)).project(cam);
      return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H };
    },
    /** A studio photo: many exposures with the lamp and the lens moved a little, averaged into one. For a stage
     * of its own (`paused`). Without a graphics chip one exposure can hold up the page for a while, so there it is one, with one lamp. */
    async photo(of: Partial<Show>, { w, h, view, min, shots = 10, happy = false, msg = "" }: StillOptions): Promise<string> {
      await api.set({ ...of, min });
      const r = bot!;
      const out = document.createElement("canvas");
      out.width = w;
      out.height = h;
      const g = out.getContext("2d")!;
      const at = 1e4;
      const posed: Partial<Act> = { apart: 0, button: show.button ? 1 : 0, wake: 0, squash: NEVER, nodAt: NEVER, look: 0, lookY: 0, eye: [0, 0], eyeTo: Infinity, msg, msgTo: msg ? Infinity : 0, happyTo: happy ? Infinity : 0, printAt: NEVER, manual: null, sketching: false, empty: false, bed: 1, bedTo: 1, gantry: 0, gantryTo: 0, wasPrinting: false };
      Object.assign(act, posed);
      const v: View = { dist: 700, y: 66, x: 0, oy: 0.02, tilt: 0.13, yaw: -0.36, night: 0, ...view };
      shell.color.set(show.color);
      rig.rotation.y = v.yaw;
      printing(r, at, 0);
      pose(r, at);
      screen.draw({ ...mood(at, 0), open: 1 });
      light(0, r);
      gl.setPixelRatio(1);
      gl.setSize(w, h, false);
      for (let i = 0; i < (level ? 1 : shots); i++) {
        const from = performance.now();
        const t = i * 2.39996;
        const far = Math.sqrt((i + 0.5) / shots);
        key.position.set(Math.cos(t) * far * 70, 0, Math.sin(t) * far * 70);
        shoot({ ...v, x: v.x + (Math.cos(t * 1.7) * 0.5) / w, oy: v.oy + (Math.sin(t * 1.7) * 0.5) / h }, w, h);
        gl.render(scene, cam);
        g.globalAlpha = 1 / (i + 1);
        g.drawImage(canvas, 0, 0, w, h);
        // The very first also prepares the materials, so the second one is timed.
        if (!level && i === 1 && performance.now() - from > 60) {
          level = 1;
          oneLamp();
        }
      }
      return out.toDataURL("image/webp", 0.92);
    },
    /** Stops everything. `release` also gives the graphics context back, for a canvas that isn't used again. */
    end(release = false) {
      ended = true;
      gone.abort();
      cancelAnimationFrame(raf);
      if (bot) dropRobot(bot, look);
      bot = null;
      screen.texture.dispose();
      gl.dispose();
      if (release) gl.forceContextLoss();
    },
  };
  canvas.addEventListener("webglcontextrestored", () => void (drawnAs = null), { signal: gone.signal });
  raf = requestAnimationFrame(frame);
  return api;
}
