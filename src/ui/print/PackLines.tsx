"use client";
import { usePrep } from "./usePrinter";

/** Two lines of the Export tab's list of what the pack holds. */
export function PackLines() {
  const { prep } = usePrep();
  const n = prep?.plates.length;
  return (
    <>
      <li>{prep ? `🧩 ${n} print ${n === 1 ? "plate" : "plates"}, laid out for ${prep.printer.name}` : "🧩 Print plates, counted once the model is built"}</li>
      <li>📐 Fit-test pieces, to try your parts before the full print</li>
    </>
  );
}
