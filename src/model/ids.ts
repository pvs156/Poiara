export const FEATURE_IDS = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"] as const;
export type FeatureId = (typeof FEATURE_IDS)[number];

export const PART_IDS = [
  "esp32s3-devkitc1",
  "oled-1.3-sh1106",
  "buzzer-passive-12mm",
  "button-tact-12mm",
  "servo-sg90",
  "wires-dupont-ff-20",
  "screws-m2x8",
] as const;
export type PartId = (typeof PART_IDS)[number];

export const STYLE_IDS = ["rounded-cube", "retro-tv"] as const;
export type StyleId = (typeof STYLE_IDS)[number];

export const PIECE_NAMES = ["body", "head", "neck", "back", "pin"] as const;
export type PieceName = (typeof PIECE_NAMES)[number];
