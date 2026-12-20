import type { FeatureId, PartId } from "@/model/ids";

export type Feature = {
  name: string;
  description: string;
  needs: PartId[];
  module: string;
  keywords: string[];
  dependsOn?: FeatureId[];
};

export const FEATURES: Record<FeatureId, Feature> = {
  clock: {
    name: "Show the time",
    description: "Keeps time over Wi-Fi and shows it on the screen.",
    needs: ["oled-1.3-sh1106"],
    module: "clock",
    keywords: ["time", "clock", "hour", "minute", "date", "watch"],
  },
  reminders: {
    name: "Reminders",
    description: "Add reminders on the bot's own web page; it shows them and alerts you.",
    needs: ["oled-1.3-sh1106"],
    module: "reminders",
    keywords: ["remind", "reminder", "reminders", "todo", "to-do", "schedule", "task", "meeting", "appointment"],
    dependsOn: ["clock", "dismiss-button", "alarm-sound"],
  },
  face: {
    name: "Animated face",
    description: "Blinking eyes on the screen give it personality.",
    needs: ["oled-1.3-sh1106"],
    module: "face",
    keywords: ["face", "eyes", "eye", "cute", "expression", "emotion", "blink", "smile", "personality"],
  },
  "alarm-sound": {
    name: "Alarm sound",
    description: "Beeps when a reminder fires.",
    needs: ["buzzer-passive-12mm"],
    module: "buzzer",
    keywords: ["alarm", "beep", "sound", "buzz", "ring", "noise", "chime", "alert"],
  },
  "dismiss-button": {
    name: "Dismiss button",
    description: "A button on top to silence or dismiss.",
    needs: ["button-tact-12mm"],
    module: "button",
    keywords: ["button", "dismiss", "press", "snooze", "tap"],
  },
  nod: {
    name: "Nodding head",
    description: "The head nods on a small servo when something happens.",
    needs: ["servo-sg90"],
    module: "nod",
    keywords: ["nod", "nods", "nodding", "tilt", "head", "move", "moves", "moving", "motion", "wave"],
  },
  speech: {
    name: "Speaks out loud",
    description: "Says your reminders and answers out loud through a small speaker.",
    needs: ["amp-max98357a", "speaker-28mm"],
    module: "speech",
    keywords: ["speak", "speaks", "speaking", "talk", "talks", "loud", "speaker", "say", "says"],
  },
  voice: {
    name: "Voice commands",
    description: "Hold the button and ask for a reminder, the time or your next reminder.",
    needs: ["mic-inmp441", "button-tact-12mm"],
    module: "voice",
    keywords: ["voice", "listen", "listens", "ask", "command", "commands", "hear", "microphone", "mic"],
    dependsOn: ["speech", "reminders"],
  },
};
