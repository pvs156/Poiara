"use client";
import { useProject } from "@/model/store";
import { useWorkshop } from "@/stores/workshop";
import { PrinterForm } from "./PrinterForm";
import { choosePrinter } from "./usePrinter";

/** "My printer" in My Workshop: what new designs start with. */
export function WorkshopPrinter() {
  const printer = useWorkshop((s) => s.data.printer);
  const writeError = useWorkshop((s) => s.writeError);
  const hasParts = useProject((s) => s.project.parts.length > 0);
  return (
    <section className="print-workshop" aria-labelledby="print-workshop-title">
      <h3 id="print-workshop-title">My printer</h3>
      <p className="note">New designs start with this printer.{hasParts && " If you change it here, the open design uses it too."}</p>
      <PrinterForm value={printer} onChange={choosePrinter} />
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
