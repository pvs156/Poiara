import type { FeatureId, PartId } from "@/model/ids";

export type Feature = {
  name: string;
  description: string;
  needs: PartId[];
  module: string;
  keywords: string[];
  dependsOn?: FeatureId[];
  /** Those of `dependsOn` that only come along by default: it works without them when they are ruled out. */
  canDoWithout?: FeatureId[];
};

export const FEATURES: Record<FeatureId, Feature> = {
  clock: {
    name: "Show the time",
    description: "Keeps time over Wi-Fi and shows it on the screen.",
    needs: ["ips-2.4-ili9341"],
    module: "clock",
    keywords: ["time", "clock", "hour", "minute", "date", "watch", "hourly", "timepiece", "timekeeper"],
  },
  reminders: {
    name: "Reminders",
    description: "Add reminders on the bot's own web page; it shows them and alerts you.",
    needs: ["ips-2.4-ili9341"],
    module: "reminders",
    keywords: ["remind", "reminder", "reminders", "todo", "to-do", "schedule", "task", "scheduler", "meeting", "appointment"],
    dependsOn: ["clock", "dismiss-button", "alarm-sound"],
    canDoWithout: ["alarm-sound"],
  },
  face: {
    name: "Animated face",
    description: "Blinking eyes on the screen give it personality.",
    needs: ["ips-2.4-ili9341"],
    module: "face",
    keywords: ["face", "eyes", "eye", "cute", "expression", "emotion", "blink", "smile", "smiley", "emotional", "personality"],
  },
  "alarm-sound": {
    name: "Alarm sound",
    description: "Beeps when a reminder fires.",
    needs: ["buzzer-ps1240"],
    module: "buzzer",
    keywords: ["alarm", "beep", "sound", "buzz", "ring", "noise", "chime", "alert", "beeper", "buzzer"],
  },
  "dismiss-button": {
    name: "Dismiss button",
    description: "A button on top to silence or dismiss.",
    needs: ["button-adafruit-4431"],
    module: "button",
    keywords: ["button", "dismiss", "press", "snooze", "tap"],
  },
  nod: {
    name: "Nodding head",
    description: "The head nods on a small servo when something happens.",
    needs: ["servo-sg90"],
    module: "nod",
    keywords: ["nod", "nods", "nodding", "tilt", "head", "move", "moves", "moving", "motion", "movement", "wave"],
  },
  speech: {
    name: "Speaks out loud",
    description:
      "Says your reminders and answers out loud through a small speaker. Reminder text is sent to Poiara's server and the AI services it uses (Cloudflare) to be turned into speech. Poiara doesn't keep it.",
    needs: ["amp-max98357a", "speaker-28mm"],
    module: "speech",
    keywords: ["speak", "speaks", "speaking", "talk", "talks", "loud", "speaker", "say", "says", "loudly", "talkative"],
  },
  voice: {
    name: "Voice commands",
    description:
      "Hold the button and ask for a reminder, the time or your next reminder. While you hold the button, your voice is recorded and sent to Poiara's server and the AI services it uses (Cloudflare, and an AI model through OpenRouter) to be understood. Poiara doesn't keep it.",
    needs: ["mic-inmp441", "button-adafruit-4431"],
    module: "voice",
    keywords: ["voice", "listen", "listens", "ask", "command", "commands", "hear", "microphone", "mic", "voice-controlled", "voice-activated"],
    dependsOn: ["speech", "reminders"],
  },
};

/** Shown in the install step and on Parts for designs with speech or voice. */
export const SPEECH_SERVER_LINE = "This bot uses Poiara's server for speech. Without Wi-Fi it still shows reminders and chimes.";

export function usesSpeechServer(features: FeatureId[]): boolean {
  return features.includes("speech") || features.includes("voice");
}
