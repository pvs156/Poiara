/**
 * What src/model/store.ts looks like once stream B connects history: a file the Worker's type check compiles
 * (worker/tsconfig.json includes src/model) that imports a browser store. tests/v1/foundation/workerTypes.test.ts
 * type-checks this file under the Worker's settings, which have no DOM types.
 */
import { useHistory } from "@/stores/history";
import { useInventory } from "@/stores/inventory";
import { useWorkshop } from "@/stores/workshop";
import { useDevices } from "@/stores/devices";

export const probe = () => [useHistory.getState().data, useInventory.getState().data, useWorkshop.getState().data, useDevices.getState().data];
