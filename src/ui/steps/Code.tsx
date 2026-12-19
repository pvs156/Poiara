"use client";
import { useDerived } from "../derive";

/** Firmware generation and compile check arrive with plan Task 9. */
export function CodeStep() {
  const { project } = useDerived();
  return (
    <section>
      <h1>Code</h1>
      <p className="lede">Poiara writes the firmware for your parts and checks it compiles.</p>
      <p className="badge">Status: {project.firmware.status === "none" ? "not generated yet" : project.firmware.status}</p>
    </section>
  );
}
