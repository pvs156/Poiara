"use client";
/** The guide's picture: the robot of /make, in the same room, at the point the builder has reached. */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { getPart } from "@/catalog/parts";
import { STYLES } from "@/geometry/styles";
import type { Stage, View } from "@/landing/stage/stage";
import { sheetOf } from "@/landing/words";
import type { ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";
import { roomOf } from "../make/room";
import { dataOf, showOf } from "../make/show";
import { stillNow, useStage } from "../make/useStage";
import { useModel, useOpened, wiredKey } from "../state";
import { lookIn, lookMs, type GuideLook } from "./look";

/** A time for the face to show that doesn't change while the picture is looked at. */
const SHOWN_MIN = 10 * 60 + 8;

function cameraFor(look: GuideLook, doc: ProjectDoc, near: boolean, room: number): Partial<View> {
  const { params, styleId } = doc.shell;
  const top = STYLES[styleId].topZ(params);
  const pivot = STYLES[styleId].pivotZ(params);
  const at: Record<GuideLook["view"], { dist: number; y: number; tilt: number; yaw: number }> = {
    side: { dist: 660, y: top * 0.5, tilt: 0.2, yaw: -1 },
    neck: look.hinge ? { dist: 370, y: pivot + 2, tilt: 0.16, yaw: -1.1 } : { dist: 440, y: pivot + 6, tilt: 0.12, yaw: -1.18 },
    whole: { dist: 780, y: top * 0.52, tilt: 0.14, yaw: -0.32 },
    back: { dist: 800, y: top * 0.5, tilt: 0.2, yaw: -2.5 },
    apart: { dist: 960, y: top * 0.5 + 34, tilt: 0.16, yaw: -0.5 },
    printer: { dist: 1180, y: 96, tilt: 0.2, yaw: -0.4 },
  };
  const v = at[look.view];
  return { night: 0, x: 0, oy: 0, tilt: v.tilt, yaw: v.yaw, y: v.y, dist: v.dist * (near ? 0.6 : 1) * Math.max(1, 0.95 / room) };
}

export type GuideStageProps = {
  look: GuideLook;
  /** Another one plays the step again. */
  play: string;
  near: boolean;
  /** Built, and what was checked works. */
  alive: boolean;
  /** The stage, for the step's picture; null while there is none. */
  onStage?: (s: Pick<Stage, "still"> | null) => void;
};

export function GuideStage({ look, play, near, alive, onStage }: GuideStageProps) {
  const host = useRef<HTMLDivElement>(null);
  const grab = useRef<HTMLDivElement>(null);
  const over = useRef<SVGSVGElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const paused = useRef(false);
  const { stage, none } = useStage(host, grab, paused);
  const project = useProject((s) => s.project);
  const pieces = useModel((s) => s.pieces);
  const status = useModel((s) => s.status);
  const opened = useOpened();
  const [size, setSize] = useState({ w: 1, h: 1 });
  const worn = useRef("");

  useEffect(() => {
    const el = host.current!;
    const measure = () => setSize({ w: el.clientWidth || 1, h: el.clientHeight || 1 });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  useEffect(() => {
    onStage?.(stage);
    return () => onStage?.(null);
  }, [stage, onStage]);

  // ---------- the design ----------
  useEffect(() => {
    if (!stage) return;
    worn.current = "";
    stage.stopPrint();
    stage.ink(roomOf(useProject.getState().project.shell.params.color).line);
  }, [stage]);
  useEffect(() => {
    if (!stage || status !== "ready" || !pieces) return;
    const key = wiredKey(project);
    if (worn.current === key) return;
    stage.wear(dataOf(key, project, pieces));
    worn.current = key;
  }, [stage, status, pieces, project]);
  useEffect(() => {
    if (stage && opened && worn.current) stage.fill(opened.inside);
  }, [stage, opened, pieces, status]);

  // ---------- the step ----------
  const now = useRef(look);
  useEffect(() => void (now.current = look));
  useEffect(() => {
    if (!stage) return;
    stage.view(cameraFor(look, project, near, size.w / size.h));
    stage.open(look.inside ? 1 : 0);
    stage.explode(look.apart ? 1 : 0);
    stage.bed(look.printing);
    const { parts, lit, bare, hot, hinge } = look;
    void stage.set({ ...showOf(project), button: parts.some((id) => id.startsWith("button-")), parts, lit, bare, hot, hinge, min: alive ? null : SHOWN_MIN }).catch(() => {});
  }, [stage, look, project, near, size, alive]);
  // What moves starts again on a new step, and on Replay.
  useEffect(() => {
    if (!stage) return;
    const still = stillNow();
    const l = now.current;
    const start = performance.now();
    stage.slide(l.slides);
    if (l.printing) stage.print(still ? 0 : 5200);
    if (l.nod) stage.nod();
    const wires = () => {
      const ms = still ? Infinity : performance.now() - start;
      void stage.set({ strands: ms > lookMs(l) ? l.strands : lookIn(l, ms) }).catch(() => {});
      if (ms > lookMs(l)) clearInterval(timer);
    };
    const timer = setInterval(wires, 100);
    wires();
    return () => {
      clearInterval(timer);
      if (l.printing) stage.stopPrint();
    };
  }, [stage, play]);
  useEffect(() => {
    if (!stage || !alive) return;
    stage.pop();
    stage.joy(2400);
    stage.nod();
  }, [stage, alive]);

  // ---------- the name of what is in hand ----------
  const lit = look.lit.join();
  const shown = useMemo(() => {
    const rows = sheetOf(project).rows;
    return look.lit.map((id) => ({ id, name: rows.find((r) => r.id === id)?.name ?? getPart(id).name }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the names only change with which parts they are
  }, [lit, project.parts]);
  useEffect(() => {
    let last = "";
    stage?.onFrame(() => {
      const g = over.current;
      const box = names.current;
      if (!g || !box) return;
      const on = now.current.inside && stage.opened > 0.9;
      const { clientWidth: w, clientHeight: h } = box;
      let lines = "";
      [...box.children].forEach((c, i) => {
        const el = c as HTMLElement;
        const to = on ? stage.at(now.current.lit[i]) : null;
        el.style.visibility = to ? "visible" : "hidden";
        if (!to) return;
        // Beside the robot, on the side its part is nearer to; two names never on one line.
        const left = i % 2 ? to.x >= w / 2 : to.x < w / 2;
        const x = left ? Math.max(el.offsetWidth + 14, w / 2 - Math.min(w * 0.36, h * 0.62)) : Math.min(w - el.offsetWidth - 14, w / 2 + Math.min(w * 0.36, h * 0.62));
        const y = Math.min(h * 0.84, Math.max(h * 0.12, to.y - h * 0.12));
        el.style.transform = `translate(${left ? x - el.offsetWidth : x}px, ${y - el.offsetHeight / 2}px)`;
        const from = left ? x + 10 : x - 10;
        lines += `<path d="M${from.toFixed(1)} ${y.toFixed(1)}L${to.x.toFixed(1)} ${to.y.toFixed(1)}"/><circle cx="${to.x.toFixed(1)}" cy="${to.y.toFixed(1)}" r="4"/>`;
      });
      if (lines !== last) g.innerHTML = last = lines;
    });
  }, [stage]);

  const tone = roomOf(project.shell.params.color);
  return (
    <div className="gs" data-alive={alive || undefined} style={{ "--room": tone.room, "--tone": tone.tone } as CSSProperties}>
      <div className="gs-canvas" ref={host} />
      <div className="gs-hold" ref={grab} />
      <svg className="gs-over" ref={over} aria-hidden />
      <div className="gs-names" ref={names}>
        {shown.map((s) => (
          <span key={s.id}>{s.name}</span>
        ))}
      </div>
      {none && <p className="gs-none">The picture needs a browser with 3D graphics. The steps work without it.</p>}
    </div>
  );
}
