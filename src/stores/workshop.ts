/** The printer new designs start with, in this browser only. Owner: stream E. */
import { createLocalStore } from "./kit";
import { EMPTY_WORKSHOP, WorkshopStateSchema, type WorkshopState } from "@/print/profile";

export const WORKSHOP_KEY = "poiara.workshop.v1";
export const useWorkshop = createLocalStore<WorkshopState>({ key: WORKSHOP_KEY, schema: WorkshopStateSchema, initial: EMPTY_WORKSHOP });
