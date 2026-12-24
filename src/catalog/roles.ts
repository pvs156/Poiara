/**
 * What a part does, whichever model it is. Two families are in use: the parts new designs are made from, and the older ones
 * that bots already built or bought keep. Ask here instead of naming a model. Pure.
 */
import { getPart } from "@/catalog/parts";
import type { PartId } from "@/model/ids";

type Lines = readonly { partId: PartId }[];
const BOARDS: PartId[] = ["esp32s3-waveshare", "esp32s3-devkitc1"];
const SCREENS: PartId[] = ["ips-2.4-ili9341", "ips-2.4-st7789", "ips-1.69-st7789", "oled-1.3-sh1106"];
const BUTTONS: PartId[] = ["button-adafruit-4431", "button-tact-12mm"];
const BUZZERS: PartId[] = ["buzzer-ps1240", "buzzer-passive-12mm"];
const CHARGERS: PartId[] = ["charger-usbc-5v", "adapter-usbc-5v3a"];

export const isBoard = (id: PartId) => BOARDS.includes(id);
export const isScreen = (id: PartId) => SCREENS.includes(id);
export const isButton = (id: PartId) => BUTTONS.includes(id);
export const isBuzzer = (id: PartId) => BUZZERS.includes(id);
export const isCharger = (id: PartId) => CHARGERS.includes(id);

const first = (is: (id: PartId) => boolean) => (parts: Lines): PartId | null => parts.find((l) => is(l.partId))?.partId ?? null;
export const boardOf = first(isBoard);
export const screenOf = first(isScreen);
export const buttonOf = first(isButton);
export const buzzerOf = first(isBuzzer);
export const chargerOf = first(isCharger);

/** The older part a design with the older board uses for the same job. */
export const OLDER: Partial<Record<PartId, PartId>> = {
  "esp32s3-waveshare": "esp32s3-devkitc1",
  "ips-2.4-ili9341": "ips-2.4-st7789",
  "button-adafruit-4431": "button-tact-12mm",
  "buzzer-ps1240": "buzzer-passive-12mm",
};
/** Parts new designs no longer use, which bots already built or bought for still do. */
const KEPT: PartId[] = [...(Object.values(OLDER) as PartId[]), "power-hub", "usbc-power-in", "adapter-usbc-5v3a"];
/** A part that can be recorded as owned: one new designs use, or one an older bot was made with. */
export const canBeOwned = (id: PartId): boolean => KEPT.includes(id) || getPart(id).approved;

/** A design with the older board: a bot that was built or bought with it. Everything about it stays as it was. */
export const isOlder = (parts: Lines): boolean => parts.some((l) => l.partId === "esp32s3-devkitc1");
