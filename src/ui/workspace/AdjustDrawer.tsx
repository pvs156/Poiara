"use client";
import { RequirementsButton } from "../intake/RequirementsButton";
import { FeaturesStep } from "../steps/Features";
import { ShapeStep } from "../steps/Shape";
import { PromisePanel } from "./PromisePanel";

/** The hand controls next to the 3D bot: the requirements, the shape and the features. While they are closed, their
 * place beside the model says what the bot will do (PromisePanel). */
export function AdjustDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return <PromisePanel />;
  return (
    <aside className="adjust" id="adjust-drawer" aria-labelledby="adjust-title">
      <div className="adjust-head">
        <h2 id="adjust-title">Adjust</h2>
        <button className="icon-btn" aria-label="Close Adjust" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="adjust-body">
        <RequirementsButton />
        <ShapeStep embedded />
        <FeaturesStep embedded />
      </div>
    </aside>
  );
}
