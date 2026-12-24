"use client";
import { RequirementsButton } from "../intake/RequirementsButton";
import { FeaturesStep } from "../steps/Features";
import { ShapeStep } from "../steps/Shape";
import { Drawer } from "./Drawer";

/** The hand controls beside the robot: the requirements, the shape and the features. */
export function AdjustDrawer({ onClose }: { onClose: () => void }) {
  return (
    <Drawer id="adjust-drawer" title="Adjust" onClose={onClose}>
      <RequirementsButton />
      <ShapeStep embedded />
      <FeaturesStep embedded />
    </Drawer>
  );
}
