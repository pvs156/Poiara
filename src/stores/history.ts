/** Saved versions of each design, in this browser only. Owner: stream B. Reach history only through this file. */
import { createLocalStore } from "./kit";
import { EMPTY_HISTORY, HistoryStateSchema, type HistoryState } from "@/history/types";

export const HISTORY_KEY = "poiara.history.v1";
export const useHistory = createLocalStore<HistoryState>({ key: HISTORY_KEY, schema: HistoryStateSchema, initial: EMPTY_HISTORY });
