"use client";
import "./print-scope.css";
import { useProject } from "@/model/store";
import { useWorkshop } from "@/stores/workshop";
import { effectivePrinter, FROM_TEXT } from "./effective";

/** "Printer: Prusa MK4S, your default printer": what this project is worked out for, and who chose it. */
export function PrinterLine() {
  const project = useProject((s) => s.project);
  const usual = useWorkshop((s) => s.data.printer);
  const { printer, from } = effectivePrinter(project, usual);
  return (
    <p className="print-scope">
      Printer: <strong>{printer.name}</strong>, {FROM_TEXT[from]}.
    </p>
  );
}
