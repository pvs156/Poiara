"use client";
import { FeaturesStep } from "../steps/Features";
import { ShapeStep } from "../steps/Shape";

/** The hand controls next to the 3D bot: what the Shape and Features steps did. */
export function AdjustDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <aside className="adjust" id="adjust-drawer" aria-labelledby="adjust-title">
      <div className="adjust-head">
        <h2 id="adjust-title">Adjust</h2>
        <button className="icon-btn" aria-label="Close Adjust" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="adjust-body">
        <ShapeStep embedded />
        <FeaturesStep embedded />
      </div>
    </aside>
  );
}
