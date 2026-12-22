"use client";
import { create } from "zustand";
import { slotFilled } from "./index";
import { Slot } from "./Slot";
import { TopbarDialogButton } from "./TopbarDialogButton";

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

/** The "My Workshop" top-bar item: one dialog holding every stream's workshop section. Hidden while no stream fills it. */
export function Workshop() {
  const open = useWorkshopDialog((s) => s.open);
  if (!slotFilled("workshop.section")) return null;
  return <TopbarDialogButton label="My Workshop" Dialog={Sections} open={open} onOpenChange={(next) => useWorkshopDialog.setState(next ? { open: true } : { open: false, request: null })} />;
}
