/**
 * Sound previews with Web Audio: the tones of the firmware's chime, beeps and alarm (mod_audio.h, mod_buzzer.h,
 * poiara.ino). They show which sound plays when. How loud a built bot is, only the bot can tell.
 */
import type { Fx } from "@/sim/types";

type Note = { hz: number; ms: number };
/** Notes play one after the other. */
export const chimeNotes: Record<"chime" | "beeps" | "beep", Note[]> = {
  chime: [
    { hz: 880, ms: 90 },
    { hz: 1320, ms: 140 },
  ],
  beeps: [
    { hz: 1800, ms: 60 },
    { hz: 2600, ms: 60 },
  ],
  beep: [{ hz: 2000, ms: 40 }],
};
/** Beep-beep, once a second. */
const ALARM = [0, 220].map((at) => ({ hz: 2400, ms: 120, at }));
const VOLUME = 0.08;

export type AudioLike = Pick<AudioContext, "currentTime" | "destination" | "createOscillator" | "createGain" | "resume" | "close">;
export type Sounds = { play: (fx: Fx) => void; alarm: (on: boolean) => void; close: () => void };

export function createSounds(ctx: AudioLike): Sounds {
  let ringing: ReturnType<typeof setInterval> | null = null;
  let closed = false;
  void ctx.resume();

  const tone = (hz: number, ms: number, atMs: number) => {
    const from = ctx.currentTime + atMs / 1000;
    const to = from + ms / 1000;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.value = hz;
    gain.gain.value = VOLUME;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => gain.disconnect();
    osc.start(from);
    osc.stop(to);
  };
  const beepBeep = () => ALARM.forEach((n) => tone(n.hz, n.ms, n.at));
  const alarm = (on: boolean) => {
    if (on === (ringing !== null) || (on && closed)) return;
    if (ringing) clearInterval(ringing);
    ringing = on ? setInterval(beepBeep, 1000) : null;
    if (on) beepBeep();
  };

  return {
    play(fx) {
      if (closed || fx === "nod" || fx === "smile") return;
      let at = 0;
      for (const n of chimeNotes[fx]) {
        tone(n.hz, n.ms, at);
        at += n.ms;
      }
    },
    alarm,
    close() {
      if (closed) return;
      alarm(false);
      closed = true;
      void ctx.close();
    },
  };
}

export const canPlaySounds = () => typeof window !== "undefined" && "AudioContext" in window;
export const openSounds = (): Sounds => createSounds(new AudioContext());
