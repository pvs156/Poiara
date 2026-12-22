"use client";
import { create } from "zustand";
import { slotFilled } from "./index";
import { Slot } from "./Slot";
import { Sheet } from "./TopbarDialogButton";

type WorkshopDialog = { open: boolean; request: string | null };
const useWorkshopDialog = create<WorkshopDialog>()(() => ({ open: false, request: null }));

/**
 * Opens "My Workshop" from anywhere (a parts row's "I have this", the requirements summary). `request` says what
 * the opener wants, in the opener's own words (for example "parts:esp32s3-devkitc1"); the section it is meant for
 * reads it with useWorkshopRequest. Does nothing while no stream fills the workshop.
 */
export function openWorkshop(request: string | null = null): void {
  if (slotFilled("workshop.section")) useWorkshopDialog.setState({ open: true, request });
}

/** What the dialog was opened for, or null. Cleared when it closes. */
export function useWorkshopRequest(): string | null {
  return useWorkshopDialog((s) => s.request);
}

function Sections() {
  return <Slot name="workshop.section" />;
}

/** The "My Workshop" top-bar button. Hidden while no stream fills the workshop. The dialog itself is WorkshopDialog. */
export function Workshop() {
  if (!slotFilled("workshop.section")) return null;
  return (
    <button className="ghost" onClick={() => useWorkshopDialog.setState({ open: true })}>
      My Workshop
    </button>
  );
}

/**
 * The one "My Workshop" dialog, holding every stream's workshop section. Studio mounts it once, outside the top bar,
 * so openWorkshop() shows it on whichever screen is up (the design or the build guide).
 */
export function WorkshopDialog() {
  const open = useWorkshopDialog((s) => s.open);
  if (!open || !slotFilled("workshop.section")) return null;
  return <Sheet title="My Workshop" Dialog={Sections} onClose={() => useWorkshopDialog.setState({ open: false, request: null })} />;
}
