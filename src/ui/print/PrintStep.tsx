"use client";
/** The print step of a build, in the chat and in the guide: which printer, one download, what to print first, and how long it takes. */
import { ESTIMATE_LABEL, formatGrams, formatTime } from "@/print/estimate";
import { formatSize } from "@/print/prep";
import { useChecks } from "../ext/useChecks";
import { useDerived } from "../derive";
import { usePack } from "../steps/usePack";
import { exportBlockers } from "../workspace/blockers";
import { PrinterForm } from "./PrinterForm";
import { choosePrinter, usePickedPrinter, usePrep } from "./usePrinter";
import "./print-step.css";

const WHY = {
  "no-parts": "There is nothing to print yet.",
  "no-fit": "The shape doesn’t fit its parts yet. Fix that first.",
  building: "The pieces are still being made.",
  error: "The body couldn’t be made. Change its shape in Adjust.",
};

export function PrintStep() {
  const d = useDerived();
  const picked = usePickedPrinter();
  const state = usePrep();
  const blockers = exportBlockers(d, useChecks()).length;
  const { busy, ready, download } = usePack(blockers);
  const { prep } = state;
  return (
    <div className="ps">
      <PrinterForm value={picked} onChange={choosePrinter} brief />
      {prep && prep.tooBig.length > 0 ? (
        <p className="warn" role="note">
          Too big for this printer: {prep.tooBig.map((p) => `${p.name} (${formatSize(p.size)})`).join(", ")}. Pick a bigger printer, or make the body smaller in Adjust.
        </p>
      ) : prep ? (
        <dl className="ps-facts">
          <div>
            <dt>Time</dt>
            <dd>{formatTime(prep.total.minutes)}</dd>
          </div>
          <div>
            <dt>{prep.printer.material}</dt>
            <dd>{formatGrams(prep.total.grams)}</dd>
          </div>
          <div>
            <dt>Prints</dt>
            <dd>
              {prep.plates.length} {prep.plates.length === 1 ? "plate" : "plates"}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="ps-note" role="status">
          {WHY[state.why]}
        </p>
      )}
      <ol className="ps-order">
        <li>
          <b>First, the fit test</b>
          <span>Small slices in print/coupons. Try your parts in them before you print the rest.</span>
        </li>
        <li>
          <b>Then the pieces</b>
          <span>{prep && prep.plates.length > 1 ? `plate-1.3mf to plate-${prep.plates.length}.3mf in the print folder, one for each plate.` : "poiara.3mf in the print folder has them all on one plate."}</span>
        </li>
      </ol>
      <button className="primary ps-go" disabled={!ready || !!busy} onClick={download}>
        {busy ?? "Download the print files"}
      </button>
      {blockers > 0 && state.prep && <p className="ps-note">Something in the design has to be fixed before the files can be made. The Export page says what.</p>}
      {prep && <p className="ps-note">Time and plastic: {ESTIMATE_LABEL}. The fit test is not counted.</p>}
    </div>
  );
}
