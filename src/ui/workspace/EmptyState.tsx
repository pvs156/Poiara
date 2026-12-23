"use client";
import { Slot } from "../ext/Slot";
import { PrinterLine } from "../print/PrinterLine";

/** The ready designs, for whoever would rather change one than describe one. */
export function EmptyState() {
  return (
    <div className="empty-state">
      <h1>Ready designs</h1>
      <p className="empty-sub">Open one, then tell Poiara what to change.</p>
      <PrinterLine />
      <Slot name="empty.main" />
    </div>
  );
}
