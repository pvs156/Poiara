export const FEATURE_IDS = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod", "speech", "voice"] as const;
export type FeatureId = (typeof FEATURE_IDS)[number];

export const PART_IDS = [
  "esp32s3-devkitc1",
  "oled-1.3-sh1106",
  "buzzer-passive-12mm",
  "button-tact-12mm",
  "servo-sg90",
  "ips-1.69-st7789",
  "ips-2.4-st7789",
  "ips-2.4-ili9341",
  "amp-max98357a",
  "speaker-28mm",
  "mic-inmp441",
  "wires-dupont-ff-20",
  "screws-m2x8",
  "usbc-power-in",
  "power-hub",
  "adapter-usbc-5v3a",
  "esp32s3-waveshare",
  "button-adafruit-4431",
  "cable-jst-ph3",
  "buzzer-ps1240",
  "charger-usbc-5v",
] as const;
export type PartId = (typeof PART_IDS)[number];

export const STYLE_IDS = ["rounded-cube", "retro-tv", "pod"] as const;
export type StyleId = (typeof STYLE_IDS)[number];

export const PIECE_NAMES = ["body", "head", "neck", "back", "pin", "frame", "board-clamp", "screen-clamp", "button-holder"] as const;
export type PieceName = (typeof PIECE_NAMES)[number];
