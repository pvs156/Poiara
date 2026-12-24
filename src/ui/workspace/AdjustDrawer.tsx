"use client";
import { RequirementsButton } from "../intake/RequirementsButton";
import { Icon } from "../make/icons";
import { FeaturesStep } from "../steps/Features";
import { ShapeStep } from "../steps/Shape";

/** The hand controls beside the robot: the requirements, the shape and the features. */
export function AdjustDrawer({ onClose }: { onClose: () => void }) {
  return (
    <aside className="adjust" id="adjust-drawer" aria-labelledby="adjust-title">
      <div className="adjust-head">
        <h2 id="adjust-title">Adjust</h2>
        <button className="icon-btn" aria-label="Close Adjust" onClick={onClose}>
          <Icon of="close" />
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
