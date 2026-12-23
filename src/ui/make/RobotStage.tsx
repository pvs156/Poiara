"use client";
/**
 * The robot beside the chat: the design's own printed pieces, closed or cut open with its planned wires. It is always
 * mounted; a page over it only stops it drawing. Everything it shows is read from the design, never made up.
 */
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { STYLES } from "@/geometry/styles";
import { loadMesh } from "@/landing/loadMesh";
import { createStage, type Stage, type View } from "@/landing/stage/stage";
import { sheetOf } from "@/landing/words";
import { useProject } from "@/model/store";
import { useDerived } from "../derive";
import { useInstalling } from "../robots/installing";
import { modelKey, useGrowthNote, useModel, useOpened, wiredKey } from "../state";
import { GrowToFit } from "../steps/GrowToFit";
import { useWorkStep } from "../workspace/Progress";
import { STEP_TEXT, useWork, workOf } from "../workspace/work";
import { openChat } from "../workspace/open";
import { isAlive, sceneOf } from "./build";
import { LABELS, pieceAt, place } from "./labels";
import { roomOf } from "./room";
import { dataOf, showOf } from "./show";
import { useDesignName } from "./useDesignName";
import { setView, useView, type Piece } from "./view";

export const PIECE_NAME: Record<Piece, string> = { screen: "Screen", head: "Head", neck: "Neck", body: "Body" };
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const stillNow = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Where the camera stands. `room`: width by height of the picture. */
function cameraFor(at: { apart: boolean; alive: boolean; printing: boolean; picked: Piece | null; tall: boolean }, room: number): Partial<View> {
  const v = at.apart
    ? { dist: 800, y: 74, tilt: 0.2, yaw: -1 }
    : at.alive
      ? { dist: 1120, y: 86, tilt: 0.12, yaw: -0.2 }
      : at.printing
        ? { dist: 1210, y: 98, tilt: 0.2, yaw: -0.4 }
        : { dist: 960, y: 74, tilt: 0.15, yaw: -0.32 };
  const near = at.picked === "screen" && !at.apart;
  const dist = v.dist * (near ? 0.85 : 1) * (at.tall ? 1.12 : 1) * Math.max(1, (at.apart ? 0.95 : 0.9) / room);
  return { night: 0, x: 0, oy: at.alive && !at.apart ? 0.12 : 0.01, tilt: v.tilt, yaw: near ? -0.08 : v.yaw, dist, y: v.y + (at.tall ? 10 : 0) };
}

/** The stage on this page, or null while there is none; `none` once it is known that this browser can't draw it. */
function useStage(host: React.RefObject<HTMLDivElement | null>, grab: React.RefObject<HTMLDivElement | null>, paused: React.RefObject<boolean>) {
  const [state, setState] = useState<{ stage: Stage | null; none: boolean }>({ stage: null, none: false });
  useEffect(() => {
    // A canvas of its own for each start: one whose graphics were given back can't be drawn on again.
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    host.current!.prepend(canvas);
    let stage: Stage | null = null;
    try {
      stage = createStage(canvas, { load: loadMesh, grab: grab.current!, still: stillNow(), paused: () => paused.current });
      stage.bed(true);
      stage.clear();
    } catch {
      canvas.remove();
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the stage only exists once its canvas is on the page
    setState({ stage, none: !stage });
    return () => {
      stage?.end(true);
      canvas.remove();
    };
  }, [host, grab, paused]);
  return state;
}

export function RobotStage({ covered }: { covered: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const grab = useRef<HTMLDivElement>(null);
  const over = useRef<SVGSVGElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const paused = useRef(covered);
  useEffect(() => void (paused.current = covered), [covered]);
  const { stage, none } = useStage(host, grab, paused);

  const { project, issues, pinError } = useDerived();
  const openId = useProject((s) => s.openId);
  const name = useDesignName();
  const model = useModel();
  const opened = useOpened();
  const step = useWorkStep();
  const first = useWork((s) => workOf(s, openId)?.hadParts === false);
  const { inside, picking, picked, building } = useView();
  const pct = useInstalling((s) => (s.on ? s.pct : null));
  const growth = useGrowthNote((s) => s.note);
  const [size, setSize] = useState({ w: 1, h: 1 });
  const [demo, setDemo] = useState<"print" | "wires" | null>(null);

  const hasParts = project.parts.length > 0;
  const alive = isAlive(project);
  const scene = building === openId && hasParts && !alive ? sceneOf(project) : null;
  const apart = inside && hasParts;
  const printing = !apart && (demo === "print" || !!scene?.printing || !hasParts);
  const tone = roomOf(project.shell.params.color);
  const ready = model.status === "ready" && !!model.pieces && model.builtKey === modelKey(project);
  const making = !!step && first;

  useEffect(() => {
    const el = host.current!;
    const measure = () => setSize({ w: el.clientWidth || 1, h: el.clientHeight || 1 });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  // ---------- the design on the stage ----------
  const worn = useRef<{ openId: string; key: string; style: string; filled: string }>({ openId: "", key: "", style: "", filled: "" });
  /** Being made for the first time in front of the person: it is printed and shown around. */
  const debut = useRef(false);
  useEffect(() => {
    if (!stage) return;
    if (worn.current.openId !== openId) {
      stage.shed();
      stage.hush();
      worn.current = { openId, key: "", style: "", filled: "" };
      debut.current = false;
    }
    // A design that is here already shows at once, in a plain body until its own is made. No design: an empty printer.
    if (making) return;
    if (!hasParts) {
      stage.shed();
      stage.clear();
      worn.current = { openId, key: "", style: "", filled: "" };
      debut.current = false;
    } else if (!worn.current.key) stage.stopPrint();
  }, [stage, openId, hasParts, making]);
  useEffect(() => {
    if (!stage) return;
    stage.ink(roomOf(project.shell.params.color).line);
    void stage.set(showOf(project)).catch(() => {});
  }, [stage, project]);
  useEffect(() => {
    if (!stage || !making) return;
    if (!debut.current) {
      debut.current = true;
      stage.clear();
      stage.sleep();
    }
    if (step === "building" && !worn.current.key) stage.sketch(1400);
  }, [stage, making, step]);
  useEffect(() => {
    if (!stage || !ready || !hasParts) return;
    const doc = useProject.getState().project;
    const key = wiredKey(doc);
    const was = worn.current;
    if (was.key === key) return;
    stage.wear(dataOf(key, doc, model.pieces!));
    const style = doc.shell.styleId;
    worn.current = { openId, key, style, filled: "" };
    const show = debut.current || (was.style !== "" && was.style !== style);
    debut.current = false;
    if (!show) {
      stage.stopPrint();
      if (was.key) stage.pop();
      return;
    }
    // Its body is printed, then it looks around; the first time, with a look at how it is wired.
    const isNew = !was.key;
    const still = stillNow();
    const live = () => worn.current.key === key;
    void (async () => {
      setDemo("print");
      stage.print(still ? 0 : 2600);
      await wait(still ? 0 : 2700);
      if (!live()) return;
      stage.stopPrint();
      setDemo(null);
      stage.joy(2400);
      if (doc.parts.some((p) => p.partId === "servo-sg90")) stage.nod();
      if (!isNew || still || useView.getState().chosen) return;
      for (let i = 0; i < 60 && live() && !worn.current.filled; i++) await wait(200);
      if (!live() || !worn.current.filled || useView.getState().chosen) return;
      const keys = doc.pins.map((p) => `${p.partId}-${p.partPin}`);
      setView({ inside: true });
      setDemo("wires");
      void stage.set({ strands: [] });
      await wait(1000);
      for (let i = 1; i <= keys.length && live(); i++) {
        void stage.set({ strands: keys.slice(0, i) });
        await wait(80);
      }
      void stage.set({ strands: null });
      await wait(1600);
      if (!live()) return;
      setDemo(null);
      if (!useView.getState().chosen) setView({ inside: false });
    })();
  }, [stage, ready, hasParts, model.pieces, openId, project]);
  useEffect(() => {
    const w = worn.current;
    if (!stage || !opened || !w.key || w.filled === w.key || w.key !== wiredKey(project)) return;
    stage.fill(opened.inside);
    w.filled = w.key;
  }, [stage, opened, project, ready]);

  // ---------- what it shows of the design ----------
  const strands = scene?.strands?.join() ?? null;
  const about = scene?.about ?? null;
  useEffect(() => {
    if (!stage || demo) return;
    void stage.set({ strands: strands === null ? null : strands.split(",").filter(Boolean), about });
  }, [stage, strands, about, demo]);
  // Each step of the build starts from the side it is about.
  const stepId = scene ? `${project.commission?.currentId ?? project.guide.current}:${scene.inside}` : null;
  const stepInside = scene?.inside;
  const stepPrints = scene?.printing;
  useEffect(() => {
    if (stepId === null || stepInside === undefined) return;
    setView({ inside: stepInside });
    if (stepPrints) stage?.print(5200);
    return () => {
      if (stepPrints) stage?.stopPrint();
    };
  }, [stage, stepId, stepInside, stepPrints]);
  useEffect(() => {
    if (!stage) return;
    stage.view(cameraFor({ apart, alive, printing, picked, tall: project.shell.styleId === "retro-tv" }, size.w / size.h));
    stage.open(apart ? 1 : 0);
    stage.bed(printing);
    void stage.set({ bare: printing && hasParts });
  }, [stage, apart, alive, printing, picked, project.shell.styleId, size, hasParts]);
  useEffect(() => void stage?.set({ progress: pct === null ? null : pct / 100 }), [stage, pct]);
  const lived = useRef(alive);
  useEffect(() => {
    if (alive && !lived.current && stage) {
      setView({ inside: false });
      stage.pop();
      stage.say(`Hi, I'm ${name}`, 5200);
    }
    lived.current = alive;
  }, [stage, alive, name]);

  // ---------- the names beside its parts ----------
  const rows = sheetOf(project).rows;
  const shown = LABELS.flatMap((l) => {
    const row = rows.find((r) => r.id === l.id);
    return row && (!about || about === l.id) ? [{ ...l, row }] : [];
  });
  const draw = useRef<() => void>(() => {});
  useEffect(() => {
    draw.current = () => {
      const g = over.current;
      const box = labels.current;
      if (!stage || !g || !box) return;
      const on = apart && stage.opened > 0.9;
      box.dataset.on = String(on);
      if (!on) return void (g.innerHTML = "");
      const wide = size.w > 560;
      let lines = "";
      shown.forEach((l, i) => {
        const el = box.children[i] as HTMLElement | undefined;
        const to = stage.at(l.at);
        if (!el || !to) return;
        const p = place(l, size, wide, to);
        el.style.cssText = l.side === "l" ? `top:${p.y}px;right:${size.w - p.x}px` : `top:${p.y}px;left:${p.x}px`;
        lines += `<path d="${p.path}"/><circle cx="${to.x}" cy="${to.y}" r="4"/>`;
      });
      g.innerHTML = lines;
    };
  });
  useEffect(() => stage?.onFrame(() => draw.current()), [stage]);

  // ---------- pointing at a piece ----------
  const [tip, setTip] = useState<{ piece: Piece; x: number; y: number } | null>(null);
  const under = (e: { clientX: number; clientY: number }) => {
    const r = host.current!.getBoundingClientRect();
    const at = { x: e.clientX - r.left, y: e.clientY - r.top };
    const piece = stage && pieceAt(stage, at.x, at.y, STYLES[project.shell.styleId].nods);
    return piece ? { piece, ...at } : null;
  };
  useEffect(() => {
    if (!picking) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setView({ picking: false });
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      setTip(null);
    };
  }, [picking]);
  const pick = (piece: Piece) => {
    setView({ picked: piece, picking: false });
    openChat();
  };

  const status = statusOf(issues.length, model.status, model.error);
  const fitIssues = [...(pinError ? [pinError] : []), ...issues.map((i) => i.message)];
  const doing = demo === "wires" ? STEP_TEXT.wiring : demo === "print" ? "Printing the body" : step ? STEP_TEXT[step] : "";
  const style = { "--room": alive && !apart ? undefined : tone.room } as CSSProperties;
  return (
    <section id="panel-bot" tabIndex={-1} className={["mk-stage", alive && !apart && "alive", picking && "picking"].filter(Boolean).join(" ")} aria-label="Your robot" style={style} inert={covered}>
      <div className="mk-word" aria-hidden>
        {name}
      </div>
      <div className="mk-canvas" ref={host} />
      <div
        className="mk-hold"
        ref={grab}
        onPointerMove={(e: PointerEvent) => picking && setTip(under(e))}
        onClick={(e) => {
          const at = picking && under(e);
          if (at) pick(at.piece);
        }}
      />
      <svg className="mk-over" ref={over} aria-hidden />
      <div className="mk-labels" ref={labels} data-on="false">
        {shown.map(({ id, side, row }) => (
          <div key={id} className={`mk-label ${side}`}>
            {row.name}
            <small>{row.exact.split(",")[0]}</small>
          </div>
        ))}
      </div>
      {tip && (
        <div className="mk-tip" style={{ left: tip.x, top: tip.y }}>
          {PIECE_NAME[tip.piece]}
        </div>
      )}
      {picking && (
        <div className="mk-pieces" role="group" aria-label="Which part?">
          {(Object.keys(PIECE_NAME) as Piece[])
            .filter((p) => STYLES[project.shell.styleId].nods || (p !== "head" && p !== "neck"))
            .map((p) => (
              <button key={p} onClick={() => pick(p)}>
                {PIECE_NAME[p]}
              </button>
            ))}
        </div>
      )}
      {!hasParts && !step && <p className="mk-quiet">{none ? "Your robot’s picture needs a browser with 3D graphics." : "Your robot is made here."}</p>}
      {doing && (
        <p className="mk-doing" aria-hidden>
          {doing}
        </p>
      )}
      {hasParts && (
        <p className={model.status === "error" && !issues.length ? "model-status" : "model-status mk-unseen"} data-testid="model-status">
          {status}
        </p>
      )}
      {fitIssues.length > 0 && !step ? (
        <div className="fit-warn" role="alert">
          <strong>It doesn&apos;t fit yet.</strong> {fitIssues[0]}
          {fitIssues.length > 1 && ` (and ${fitIssues.length - 1} more)`}{" "}
          <span className="fit-ways">
            {/* The steps in the chat have the same button while they are open. */}
            {issues.length > 0 && building !== openId && <GrowToFit />}
            <button className="linkish" onClick={() => setView({ drawer: "adjust" })}>
              Adjust it
            </button>
          </span>
        </div>
      ) : (
        growth && (
          <div className="fit-note" role="status">
            {growth}
          </div>
        )
      )}
    </section>
  );
}

function statusOf(issues: number, status: string, error?: string): string {
  if (issues) return "Fix the shape to rebuild";
  if (status === "error") return `Model error: ${error}`;
  return status === "ready" ? "Model ready" : "Building model…";
}
