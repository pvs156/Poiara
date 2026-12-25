/**
 * The bot's screen: the shapes and words firmware/poiara/mod_display.h and mod_face.h draw, in the same places.
 * Pure: a Pen does the drawing (src/ui/sim/BotScreen.tsx has one for a canvas).
 */
import type { DisplayKind } from "@/firmware/settings";
import type { ScreenView } from "./types";
import { EMOJI_COLOURS, type EmojiArt } from "@/emoji/art";
import { splitEmoji } from "@/emoji/text";

export const SCREEN_SIZE: Record<DisplayKind, { w: number; h: number; color: boolean }> = {
  "ips-2.4": { w: 320, h: 240, color: true },
  "ips-2.4-ili9341": { w: 320, h: 240, color: true },
  "ips-1.69": { w: 240, h: 280, color: true },
  "oled-1.3": { w: 128, h: 64, color: false },
};

export type PenColor = "white" | "black" | "coral" | `#${string}`;
/** The firmware's Screen (screen.h). Text has its baseline at y; size 1 is small, 2 a heading, 3 large digits. */
export type Pen = {
  width: (s: string, size: 1 | 2 | 3) => number;
  box: (x: number, y: number, w: number, h: number, r: number, c: PenColor) => void;
  disc: (x: number, y: number, r: number, c: PenColor) => void;
  tri: (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, c: PenColor) => void;
  text: (x: number, y: number, s: string, size: 1 | 2 | 3) => void;
};
/** For the face's own movement: a time that runs, and how often it blinks. */
export type FaceTime = { ms: number; blinkS: number };

const BLINK_MS = 140;
const GLANCE_EVERY_MS = 7000;
const GLANCE_FOR_MS = 600;
const div = Math.trunc;

/** draw_face(). The real face blinks at slightly uneven times; here it is even. */
function face(p: Pen, W: number, color: boolean, y0: number, h: number, happy: boolean, { ms, blinkS }: FaceTime) {
  const closed = ms % (blinkS * 1000) < BLINK_MS;
  const k = div(W / 128);
  const eyeW = 26 * k;
  const gap = 24 * k;
  let eyeH = div((h * 6) / 10);
  if (happy) eyeH = div((eyeH * 2) / 3);
  const glancing = color && ms % GLANCE_EVERY_MS >= GLANCE_EVERY_MS - GLANCE_FOR_MS;
  const aside = glancing ? div(W / 12) * (div(ms / GLANCE_EVERY_MS) % 2 ? -1 : 1) : 0;
  const cx = div(W / 2) + aside;
  const cy = y0 + div(h / 2) - (happy ? div(h / 10) : 0);
  for (const side of [-1, 1]) {
    const x = cx + side * (gap / 2 + eyeW / 2) - eyeW / 2;
    if (closed) p.box(x, cy - k, eyeW, 3 * k, 0, "white");
    else p.box(x, cy - div(eyeH / 2), eyeW, eyeH, 7 * k, "white");
    if (color) p.disc(x + eyeW / 2 + side * div(eyeW / 3), cy + div(eyeH / 2) + 10 * k, 8 * k, "coral");
  }
  if (happy) {
    const r = 10 * k;
    const my = cy + div(eyeH / 2) + 4 * k;
    p.disc(cx, my, r, "white");
    p.disc(cx, my - 3 * k, r - 2 * k, "black");
    p.box(cx - r - 1, my - r - 1, 2 * r + 2, r + 1 - 3 * k, 0, "black");
  }
}

/** draw_wrapped(): whole words, and a word wider than the screen is cut. */
function wrapped(p: Pen, W: number, str: string, y: number, lineH: number, size: 1 | 2 = 1, centred = false) {
  const x = W > 128 ? 8 : 0;
  const room = W - 2 * x;
  let line = "";
  const put = (s: string) => {
    p.text(centred ? div((W - p.width(s, size)) / 2) : x, y, s, size);
    y += lineH;
  };
  for (const word of str.split(" ").filter(Boolean)) {
    let next = line ? `${line} ${word}` : word;
    if (line && p.width(next, size) > room) {
      put(line);
      next = word;
    }
    while (next.length > 1 && p.width(next, size) > room) {
      let n = next.length;
      while (n > 1 && p.width(next.slice(0, n), size) > room) n--;
      put(next.slice(0, n));
      next = next.slice(n);
    }
    line = next;
  }
  if (line) put(line);
}

/** drawEmoji(). */
function emoji(p: Pen, art: EmojiArt, color: boolean, x: number, y: number, size: number) {
  for (const s of art.shapes) {
    const k = EMOJI_COLOURS[s[s.length - 1] as keyof typeof EMOJI_COLOURS];
    const c: PenColor = !color ? (k.lit ? "white" : "black") : k.hex === "#ffffff" ? "white" : k.hex === "#000000" ? "black" : k.hex;
    const v = (s.slice(1, -1) as number[]).map((n) => div((n * size) / 100));
    if (s[0] === "disc") p.disc(x + v[0], y + v[1], v[2], c);
    else if (s[0] === "tri") p.tri(x + v[0], y + v[1], x + v[2], y + v[3], x + v[4], y + v[5], c);
    else p.box(x + v[0], y + v[1], Math.max(1, v[2]), Math.max(1, v[3]), v[4], c);
  }
}

/** draw_emoji_alert(). */
function emojiAlert(p: Pen, W: number, H: number, color: boolean, arts: EmojiArt[], words: string) {
  const big = H > 64;
  const gap = big ? 12 : 4;
  const n = arts.length;
  const size = Math.min(div((W - 2 * gap - (n - 1) * gap) / n), words ? (big ? 112 : 26) : big ? 170 : 54);
  const x = div((W - n * size - (n - 1) * gap) / 2);
  const y = words ? (big ? 10 + div((112 - size) / 2) : 0) : div((H - size) / 2);
  arts.forEach((a, i) => emoji(p, a, color, x + i * (size + gap), y, size));
  if (words) wrapped(p, W, words, big ? 154 : 38, big ? 28 : 12, big ? 2 : 1, true);
}

/** loop_display(), on a black screen. */
export function drawView(p: Pen, view: ScreenView, kind: DisplayKind, time: FaceTime): void {
  const { w: W, h: H, color } = SCREEN_SIZE[kind];
  const big = H > 64;
  const centred = (s: string, y: number, size: 1 | 2 | 3) => p.text(div((W - p.width(s, size)) / 2), y, s, size);
  switch (view.kind) {
    case "none":
    case "off":
      return;
    case "status":
      return wrapped(p, W, view.text, (big ? 22 : 13) + 1, big ? 22 : 13);
    case "smile":
      return face(p, W, color, div(H / 16), div((H * 56) / 64), true, time);
    case "alert": {
      const { arts, words } = splitEmoji(view.text);
      if (arts.length) return emojiAlert(p, W, H, color, arts, words);
      const top = div((H * 24) / 64);
      if (view.face) {
        face(p, W, color, 0, top, true, time);
        wrapped(p, W, view.text, top + (big ? 34 : 12), big ? 22 : 12);
      } else if (view.title) {
        p.text(W > 128 ? 8 : 0, big ? 30 : 14, view.title, 2);
        wrapped(p, W, view.text, big ? 62 : 30, big ? 22 : 12);
      } else wrapped(p, W, view.text, big ? 34 : 14, big ? 32 : 15, 2);
      return;
    }
    case "home": {
      const clock = view.clock;
      if (view.face && clock !== null) face(p, W, color, 0, div((H * 40) / 64), view.happy, time);
      else if (view.face) face(p, W, color, div(H / 16), div((H * 56) / 64), view.happy, time);
      if (clock !== null) centred(clock, div((H * (view.face ? 62 : 44)) / 64), /^\d\d:\d\d$/.test(clock) ? 3 : 1);
      if (view.note) {
        const w = p.width(view.note, 1);
        const y = big ? 18 : 9;
        p.box(div((W - w) / 2) - 3, y - (big ? 14 : 8), w + 6, big ? 18 : 10, 0, "black");
        centred(view.note, y, 1);
      }
    }
  }
}

/** The screen in words, for people who can't see the picture. */
export function describeView(view: ScreenView): string {
  switch (view.kind) {
    case "none":
      return "This bot has no screen.";
    case "off":
      return "The screen is off.";
    case "status":
      return `The screen says "${view.text}"`;
    case "smile":
      return "The screen shows a smiling face.";
    case "alert":
      if (splitEmoji(view.text).arts.length) return `The screen shows "${view.text}".`;
      return `The screen shows ${view.face ? "a smiling face and " : ""}"${view.title}${view.title && view.text ? ": " : ""}${view.text}".`;
    case "home": {
      const things = [view.face ? `a ${view.happy ? "smiling " : ""}face` : "", view.clock ? (/^\d/.test(view.clock) ? view.clock : `"${view.clock}"`) : "", view.note ? `"${view.note}"` : ""].filter(Boolean);
      return things.length ? `The screen shows ${things.length > 1 ? `${things.slice(0, -1).join(", ")} and ${things.at(-1)}` : things[0]}.` : "The screen is empty.";
    }
  }
}
