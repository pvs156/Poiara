"use client";
/** The bot's screen, drawn on a canvas the way the firmware draws it (src/sim/screen.ts), and said in words for screen readers. */
import { useEffect, useRef } from "react";
import type { DisplayKind } from "@/firmware/settings";
import { describeView, drawView, SCREEN_SIZE, type FaceTime, type Pen, type PenColor } from "@/sim/screen";
import type { ScreenView } from "@/sim/types";

/** The colours of the bot's own screen (C_WHITE, C_BLACK and C_CORAL in screen.h), not of this page. */
const COLOR = { white: "#ffffff", black: "#000000", coral: "#e9603f" } as const;
const colorOf = (c: PenColor): string => (c === "white" || c === "black" || c === "coral" ? COLOR[c] : c);
/** Sizes near the firmware's fonts: small, heading, digits. */
const FONT_PX = { color: { 1: 18, 2: 24, 3: 56 }, mono: { 1: 10, 2: 13, 3: 24 } } as const;

function canvasPen(ctx: CanvasRenderingContext2D, color: boolean): Pen {
  const px = FONT_PX[color ? "color" : "mono"];
  const font = (size: 1 | 2 | 3) => void (ctx.font = `${size === 1 ? 500 : 700} ${px[size]}px Helvetica, Arial, sans-serif`);
  return {
    width(s, size) {
      font(size);
      return ctx.measureText(s).width;
    },
    box(x, y, w, h, r, c) {
      ctx.fillStyle = colorOf(c);
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
      ctx.fill();
    },
    disc(x, y, r, c) {
      ctx.fillStyle = colorOf(c);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fill();
    },
    tri(x1, y1, x2, y2, x3, y3, c) {
      ctx.fillStyle = colorOf(c);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.fill();
    },
    text(x, y, s, size) {
      font(size);
      ctx.fillStyle = COLOR.white;
      ctx.fillText(s, x, y);
    },
  };
}

export function BotScreen({ view, kind, time }: { view: ScreenView; kind: DisplayKind; time: FaceTime }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const { w, h, color } = SCREEN_SIZE[kind];
  // Twice the bot's own pixels, so words stay sharp.
  useEffect(() => {
    const ctx = ref.current?.getContext?.("2d");
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.fillStyle = COLOR.black;
    ctx.fillRect(0, 0, w, h);
    drawView(canvasPen(ctx, color), view, kind, time);
  });
  return <canvas ref={ref} className="sim-screen" width={w * 2} height={h * 2} style={{ aspectRatio: `${w} / ${h}` }} role="img" aria-label={describeView(view)} />;
}
