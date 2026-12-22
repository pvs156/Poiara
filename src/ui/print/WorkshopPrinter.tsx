"use client";
import { useWorkshop } from "@/stores/workshop";
import { PrinterForm } from "./PrinterForm";
import { makeDefault } from "./usePrinter";

/** "My printer" in My Workshop: the default for new projects. */
export function WorkshopPrinter() {
  const printer = useWorkshop((s) => s.data.printer);
  const writeError = useWorkshop((s) => s.writeError);
  return (
    <section className="print-workshop" aria-labelledby="print-workshop-title">
      <h3 id="print-workshop-title">My printer</h3>
      <p className="note">Your default: new projects start with this printer. Projects that already have one keep it.</p>
      <PrinterForm value={printer} onChange={makeDefault} />
      {writeError ? (
        <p className="issue" role="alert">
          {writeError}
        </p>
      ) : (
        <p className="note">Saved in this browser only.</p>
      )}
    </section>
  );
}
