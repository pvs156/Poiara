import * as THREE from "three";

export type FaceMood = {
  /** 1 = eyes open, 0.1 = mid-blink. */
  open: number;
  /** Where the eyes look: -1 left … 1 right. */
  look?: number;
  /** 0 = calm, 1 = happy squint (while nodding). */
  happy?: number;
  /** The local time, shown small under the face. Empty hides it. */
  time?: string;
};

const W = 256;
const H = 160;
const MINT = "#a7e3c2";

/** The bot's screen: big mint eyes, rosy cheeks, a small smile and the time. Redraws only when something changed. */
export function makeFaceTexture(): { texture: THREE.CanvasTexture; draw(mood: FaceMood): void } {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  let last = "";
  return {
    texture,
    draw({ open, look = 0, happy = 0, time = "" }: FaceMood) {
      const key = `${open.toFixed(2)}|${look.toFixed(2)}|${happy.toFixed(2)}|${time}`;
      if (key === last) return;
      last = key;
      const g = canvas.getContext("2d");
      if (!g) return;

      // Glass: near-black with a faint top glow.
      const bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, "#10181a");
      bg.addColorStop(1, "#05080a");
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);

      const dx = look * 12;
      const eyeY = 62;
      const eyeW = 46;
      const eyeH = 66;

      // Cheeks.
      g.fillStyle = "rgba(233, 96, 63, 0.35)";
      for (const x of [56, 200]) {
        g.beginPath();
        g.ellipse(x + dx * 0.4, 98, 18, 9, 0, 0, Math.PI * 2);
        g.fill();
      }

      g.fillStyle = MINT;
      g.strokeStyle = MINT;
      g.lineCap = "round";
      for (const cx of [84 + dx, 172 + dx]) {
        if (happy > 0.5) {
          // Happy squint: an upturned arc.
          g.lineWidth = 9;
          g.beginPath();
          g.arc(cx, eyeY + 12, 20, Math.PI * 1.1, Math.PI * 1.9);
          g.stroke();
          continue;
        }
        const h = Math.max(6, eyeH * open);
        g.beginPath();
        g.roundRect(cx - eyeW / 2, eyeY - h / 2, eyeW, h, Math.min(20, h / 2));
        g.fill();
        if (open > 0.5) {
          // Catch-light.
          g.fillStyle = "#ffffff";
          g.beginPath();
          g.arc(cx + 9 + look * 3, eyeY - 14, 6, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = MINT;
        }
      }

      // Smile, a little wider when happy.
      g.lineWidth = 5;
      g.beginPath();
      g.arc(128 + dx * 0.5, 92, 12 + happy * 6, Math.PI * 0.15, Math.PI * 0.85);
      g.stroke();

      if (time) {
        g.font = "500 18px ui-monospace, Menlo, monospace";
        g.textAlign = "center";
        g.fillStyle = "rgba(167, 227, 194, 0.75)";
        g.fillText(time, 128, 146);
      }
      texture.needsUpdate = true;
    },
  };
}
