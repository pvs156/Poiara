"use client";
import { useEffect, useState } from "react";
import { loadMesh } from "@/landing/loadMesh";
import { createStage, type Stage } from "@/landing/stage/stage";

/** The person asked for less motion. */
export const stillNow = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The stage on this page, or null while there is none; `none` once it is known that this browser can't draw it. */
export function useStage(host: React.RefObject<HTMLDivElement | null>, grab: React.RefObject<HTMLDivElement | null>, paused: React.RefObject<boolean>) {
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
