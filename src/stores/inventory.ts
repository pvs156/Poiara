/** The parts the builder already owns: one list per browser, shared by all designs. Owner: stream D1. */
import { createLocalStore } from "./kit";
import { EMPTY_INVENTORY, InventoryStateSchema, type InventoryState } from "@/inventory/types";

export const INVENTORY_KEY = "poiara.inventory.v1";
export const useInventory = createLocalStore<InventoryState>({ key: INVENTORY_KEY, schema: InventoryStateSchema, initial: EMPTY_INVENTORY });
