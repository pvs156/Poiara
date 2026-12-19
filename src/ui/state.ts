"use client";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { BuiltPiece } from "@/geometry/build";

export const STEPS = ["Describe", "Features", "Parts", "Shape", "Wire", "Code", "Export"] as const;
export type StepName = (typeof STEPS)[number];

type UiState = { step: number; mode: "design" | "guide"; setStep: (n: number) => void; setMode: (m: "design" | "guide") => void };

/** Open the design tool at its first step, keeping whatever project is saved. */
export function startFresh() {
  useUi.getState().setMode("design");
  useUi.getState().setStep(0);
}
export const useUi = create<UiState>()(
  persist(
    (set) => ({ step: 0, mode: "design", setStep: (step) => set({ step }), setMode: (mode) => set({ mode }) }),
    { name: "poiara.ui.v1", storage: createJSONStorage(() => localStorage) },
  ),
);

type ModelState = {
  pieces: BuiltPiece[] | null;
  status: "idle" | "building" | "ready" | "error";
  error?: string;
  /** Compiled, merged firmware image for flashing; kept in memory only. */
  firmwareBin?: Uint8Array;
  /** Step id → PNG data URL, captured while the guide is shown; used for the printable guide. */
  stills: Record<string, string>;
  set: (s: Partial<Omit<ModelState, "set">>) => void;
};
export const useModel = create<ModelState>()((set) => ({ pieces: null, status: "idle", stills: {}, set: (s) => set(s) }));
