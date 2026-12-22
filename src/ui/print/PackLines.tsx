"use client";
import { listOf } from "@/print/prep";
import { usePrep } from "./usePrinter";

/** Two lines of the Export tab's list of what the pack holds. */
export function PackLines() {
  const { prep } = usePrep();
  const n = prep?.plates.length;
  const big = prep?.tooBig.map((p) => `the ${p.name}`) ?? [];
  const plates = !prep
    ? "🧩 Print plates, counted once the model is built"
    : big.length
      ? `🧩 Print plates: ${listOf(big)} ${big.length > 1 ? "are" : "is"} too big for ${prep.printer.name}`
      : `🧩 ${n} print ${n === 1 ? "plate" : "plates"}, laid out for ${prep.printer.name}`;
  return (
    <>
      <li>{plates}</li>
      <li>📐 Fit-test pieces, to try your parts before the full print</li>
    </>
  );
}
