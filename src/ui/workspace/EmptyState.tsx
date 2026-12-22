"use client";
import { useEffect, useState } from "react";
import { buildInWorker } from "@/geometry/client";
import type { BuiltPiece } from "@/geometry/build";
import { STYLES } from "@/geometry/styles";
import { newProject } from "@/model/project";
import type { StyleId } from "@/model/ids";
import { deriveFor } from "@/derive/design";
import { Viewer } from "../Viewer";
import { useChat } from "@/chat/store";
import { isBlank } from "@/landing/links";
import { openProject } from "@/landing/start";
import { useLastProject } from "@/landing/useLastProject";
import { useProject } from "@/model/store";
import { Slot } from "../ext/Slot";
import { PrinterLine } from "../print/PrinterLine";

export const EMPTY_COPY = "Describe your bot on the left to start";
const GREY = "#d9d3c8";

/** The default body, built once per body for the empty state. */
const previews = new Map<StyleId, Promise<BuiltPiece[]>>();
function preview(styleId: StyleId): Promise<BuiltPiece[]> {
  let p = previews.get(styleId);
  if (!p) {
    const start = newProject("");
    const doc = { ...start, shell: { styleId, params: { ...STYLES[styleId].defaults } } };
    p = buildInWorker({ ...doc, ...deriveFor(doc, ["clock", "face"], styleId).patch }, { keep: true });
    p.catch(() => previews.delete(styleId));
    previews.set(styleId, p);
  }
  return p;
}

/** Before the first message: the default body in 3D, greyed out, and where to begin. */
export function EmptyState({ styleId }: { styleId: StyleId }) {
  const [pieces, setPieces] = useState<BuiltPiece[] | null>(null);
  useEffect(() => {
    let live = true;
    preview(styleId)
      .then((p) => live && setPieces(p))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [styleId]);
  const style = STYLES[styleId];
  const openId = useProject((s) => s.openId);
  const open = useProject((s) => s.designs.find((d) => d.id === s.openId));
  const chats = useChat((s) => s.byDesign);
  const last = useLastProject();
  const p = style.defaults;
  return (
    <div className="empty-state">
      <div className={pieces ? "empty-3d shown" : "empty-3d"} aria-hidden>
        {pieces && (
          <Viewer pieces={pieces} placements={[]} color={GREY} pivotZ={style.pivotZ(p)} size={{ width: p.width, depth: p.depth, height: p.height, top: style.topZ(p) }} camera="iso" />
        )}
      </div>
      <div className="empty-copy">
        <p className="empty-title">{EMPTY_COPY}</p>
        {open && isBlank(open, chats) && <p className="empty-sub">This is a new {style.name} project.</p>}
        <p className="empty-sub">Say what it should do, in your own words. Poiara picks the parts, the wiring and a body you can print.</p>
        <PrinterLine />
        {last && last.id !== openId && (
          <button className="secondary print-resume" title={last.name} onClick={() => void openProject(last.id)}>
            Resume {last.name}
          </button>
        )}
      </div>
      <Slot name="empty.main" />
    </div>
  );
}
