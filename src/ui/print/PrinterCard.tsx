"use client";
import { useProject } from "@/model/store";
import { useWorkshop } from "@/stores/workshop";
import { ESTIMATE_LABEL, formatGrams, formatTime } from "@/print/estimate";
import { formatSize, type Prep } from "@/print/prep";
import { samePrinter } from "./effective";
import { PrinterForm } from "./PrinterForm";
import { PrinterLine } from "./PrinterLine";
import { choosePrinter, makeDefault, usePickedPrinter, usePrep } from "./usePrinter";

const WHY = {
  "no-parts": "Your bot has no parts yet, so there is nothing to measure.",
  "no-fit": "The shape doesn't fit its parts yet. Fix that first, then we can measure the pieces.",
  building: "We'll measure the pieces once the model is built…",
  error: "The model couldn't be built, so its pieces can't be measured.",
};

/** `assumed`: no printer was picked, so the sizes are the generic one's. */
function Result({ prep, assumed }: { prep: Prep; assumed: boolean }) {
  const { pieces, tooBig, plates, total, printer } = prep;
  return (
    <>
      {tooBig.length > 0 ? (
        <p className="issue">
          Too big for this printer: {tooBig.map((p) => `${p.name} (${formatSize(p.size)})`).join(", ")}. Pick a bigger printer, or make the body smaller on the Bot tab.
        </p>
      ) : (
        <p className="print-fits">
          {assumed ? "Every piece fits a printer this size." : <span className="ok">✓ Every piece fits.</span>} {plates.length} {plates.length === 1 ? "plate" : "plates"}, {formatGrams(total.grams)} of {printer.material}, {formatTime(total.minutes)}.
        </p>
      )}
      <p className="note">Weight and time: {ESTIMATE_LABEL}.</p>
      <details className="print-pieces">
        <summary>Piece by piece</summary>
        <ul>
          {pieces.map((p) => (
            <li key={p.name}>
              <strong>{p.name}</strong>
              <span>{formatSize(p.size)}</span>
              <span>
                {formatGrams(p.estimate.grams)}, {formatTime(p.estimate.minutes)}
              </span>
              <small>{p.lay.replace(/^as exported, /, "")}</small>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

/** "Your printer", at the top of the Export tab. What is picked here is this project's; the default is a step of its own. */
export function PrinterCard() {
  const picked = usePickedPrinter();
  const state = usePrep();
  const writeError = useWorkshop((s) => s.writeError);
  const own = useProject((s) => s.project.printer);
  const usual = useWorkshop((s) => s.data.printer);
  const differs = Boolean(usual && picked && !samePrinter(usual, picked));
  return (
    <section className="print-card" aria-labelledby="print-card-title">
      <h2 id="print-card-title">Your printer</h2>
      <PrinterLine />
      <PrinterForm value={picked} onChange={choosePrinter} />
      {picked && (!usual || differs) && (
        <div className="print-default">
          <button className="secondary" onClick={() => makeDefault(picked)}>
            Make this my default
          </button>
          <p>New projects will start with it.</p>
        </div>
      )}
      {usual && (!picked || differs) && (
        <p className="print-usual">
          Your printer in My Workshop: {usual.name}.{" "}
          <button className="secondary" onClick={() => choosePrinter(usual)}>
            Use it for this bot
          </button>
        </p>
      )}
      <div role="status">{state.prep ? <Result prep={state.prep} assumed={!picked} /> : <p className="note">{WHY[state.why]}</p>}</div>
      {writeError ? (
        <p className="issue" role="alert">
          {writeError}
        </p>
      ) : (
        <p className="note">{own ? "Saved with this project only." : "What you pick here is for this project only."}</p>
      )}
    </section>
  );
}
