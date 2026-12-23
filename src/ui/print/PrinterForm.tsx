"use client";
import { useId, useRef, useState, type ReactNode } from "react";
import { BED_MM, CUSTOM_ID, MATERIALS, NOZZLES_MM, PRESET_NOTE, PRINTERS, SLICERS, customPrinter, isCustom, printerFrom } from "@/catalog/printers";
import type { PrinterProfile } from "@/model/v1/printer";
import { GENERIC_FDM } from "@/print/profile";
import { formatBed } from "@/print/prep";

const AXES = [
  ["x", "Bed width"],
  ["y", "Bed depth"],
  ["z", "Print height"],
] as const;

/** A length in mm. What is typed stays in the box; only a length that makes sense is saved. */
function Millimetres({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const id = useId();
  const ok = (text: string) => text.trim() !== "" && Number(text) >= BED_MM.min && Number(text) <= BED_MM.max;
  const bad = draft !== null && !ok(draft);
  return (
    <label className="print-field">
      <span>{label} (mm)</span>
      <input
        type="number"
        inputMode="decimal"
        min={BED_MM.min}
        max={BED_MM.max}
        value={draft ?? String(value)}
        aria-invalid={bad}
        aria-describedby={bad ? id : undefined}
        onChange={(e) => {
          setDraft(e.target.value);
          if (ok(e.target.value)) onChange(Number(e.target.value));
        }}
        onBlur={() => setDraft(null)}
      />
      {bad && (
        <small id={id} className="print-bad">
          Between {BED_MM.min} and {BED_MM.max} mm. Still using {value}.
        </small>
      )}
    </label>
  );
}

function PrinterName({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="print-field">
      <span>Name</span>
      <input
        type="text"
        maxLength={60}
        value={draft ?? value}
        onChange={(e) => {
          setDraft(e.target.value);
          onChange(e.target.value.trim() || customPrinter().name);
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  );
}

/** Nozzle, filament and slicer, folded away where the printer is the only question. */
const Rest = ({ brief, children }: { brief?: boolean; children: ReactNode }) =>
  brief ? (
    <details className="ps-more print-wide">
      <summary>Nozzle, plastic and slicer</summary>
      <div className="print-fields">{children}</div>
    </details>
  ) : (
    children
  );

/** The printer, nozzle, filament and slicer. `value` null: nothing picked yet, so it shows what is assumed. */
export function PrinterForm({ value, onChange, brief }: { value: PrinterProfile | null; onChange: (p: PrinterProfile) => void; brief?: boolean }) {
  const p = value ?? GENERIC_FDM;
  const custom = value !== null && isCustom(value);
  /** The custom printer last left for a listed one, so trying one doesn't lose the sizes typed in. */
  const typed = useRef<PrinterProfile | null>(null);
  const pick = (id: string) => {
    if (id === CUSTOM_ID) return onChange(typed.current ? { ...typed.current, material: p.material } : customPrinter(p));
    if (custom) typed.current = p;
    onChange(printerFrom(id, p));
  };
  const nozzles = NOZZLES_MM.includes(p.nozzleMm) ? NOZZLES_MM : [...NOZZLES_MM, p.nozzleMm].sort((a, b) => a - b);
  return (
    <div className="print-form">
      <div className="print-fields">
        <label className="print-field print-wide">
          <span>Printer</span>
          <select value={value === null ? "" : custom ? CUSTOM_ID : p.presetId} onChange={(e) => pick(e.target.value)}>
            {value === null && (
              <option value="" disabled>
                Pick your printer…
              </option>
            )}
            {PRINTERS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
            <option value={CUSTOM_ID}>Custom: type in your own sizes</option>
          </select>
        </label>
        {custom && <PrinterName value={p.name} onChange={(name) => onChange({ ...p, name })} />}
        {custom && AXES.map(([k, label]) => <Millimetres key={k} label={label} value={p.bed[k]} onChange={(v) => onChange({ ...p, bed: { ...p.bed, [k]: v } })} />)}
        <Rest brief={brief}>
          <label className="print-field">
            <span>Nozzle</span>
            <select value={String(p.nozzleMm)} onChange={(e) => onChange({ ...p, nozzleMm: Number(e.target.value) })}>
              {nozzles.map((n) => (
                <option key={n} value={String(n)}>
                  {n} mm
                </option>
              ))}
            </select>
          </label>
          <label className="print-field">
            <span>Material</span>
            <select value={p.material} onChange={(e) => onChange({ ...p, material: e.target.value as PrinterProfile["material"] })}>
              {MATERIALS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label className="print-field">
            <span>Slicer</span>
            <select value={p.slicer} onChange={(e) => onChange({ ...p, slicer: e.target.value as PrinterProfile["slicer"] })}>
              {SLICERS.map((s) => (
                <option key={s} value={s}>
                  {s === "other" ? "Another one" : s}
                </option>
              ))}
            </select>
          </label>
        </Rest>
      </div>
      <p className="note print-source">
        {value === null
          ? `Until you pick one, we assume a generic ${formatBed(p.bed)} printer.`
          : custom
            ? "Your own sizes. You'll find them in the printer's manual or in your slicer."
            : p.presetId === GENERIC_FDM.presetId
              ? "Check that your printer is at least this big."
              : `Print space ${formatBed(p.bed)}, ${PRESET_NOTE}.`}
      </p>
    </div>
  );
}
