import * as THREE from "three";

/** The bot's screen: two rounded mint eyes over the local time. */
export function makeFaceTexture(): { texture: THREE.CanvasTexture; draw(open: number, time: string): void } {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  let last = "";
  return {
    texture,
    draw(open: number, time: string) {
      const key = `${open.toFixed(2)}|${time}`;
      if (key === last) return;
      last = key;
      const g = canvas.getContext("2d");
      if (!g) return;
      g.fillStyle = "#06090a";
      g.fillRect(0, 0, 256, 128);
      g.fillStyle = "#a7e3c2";
      const eh = Math.max(4, 44 * open);
      for (const x of [84, 172]) {
        g.beginPath();
        g.roundRect(x - 18, 50 - eh / 2, 36, eh, 13);
        g.fill();
      }
      g.font = "500 24px ui-monospace, Menlo, monospace";
      g.textAlign = "center";
      g.fillText(time, 128, 112);
      texture.needsUpdate = true;
    },
  };
}
