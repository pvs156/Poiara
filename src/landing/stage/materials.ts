import * as THREE from "three";

type Uniform<T> = { value: T };

/** Printed plastic: a soft sheen, with fine layer lines that show up close. `cut` is the height that is being printed, which glows. */
export function plastic(color: string, cut: Uniform<number>): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color("#fff"), clearcoat: 0.08, clearcoatRoughness: 0.5, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  m.customProgramCacheKey = () => "poiara-plastic";
  m.onBeforeCompile = (s) => {
    s.uniforms.uCut = cut;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vLy; varying float vWy; varying vec3 vUpv;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLy = position.y; vWy = (modelMatrix * vec4(position, 1.)).y; vUpv = normalize(normalMatrix * vec3(0.,1.,0.));");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uCut; varying float vLy; varying float vWy; varying vec3 vUpv;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1., .62, .3) * (1. - smoothstep(0., 2.4, uCut - vWy)) * .9;")
      .replace(
        "#include <normal_fragment_maps>",
        "#include <normal_fragment_maps>\nfloat lp = vLy / 0.62; float la = 0.17 * (1. - smoothstep(.16, .5, fwidth(lp))) * (1. - pow(abs(dot(normal, vUpv)), 2.)); normal = normalize(normal + vUpv * cos(lp * 6.28318) * la);",
      );
  };
  return m;
}

/** The sketch: the bot as drawn lines, before it is printed. Shown between the heights `lo` and `hi`. */
export function sketchLines() {
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { ink: { value: new THREE.Color("#fff") }, lo: { value: 0 }, hi: { value: 0 } },
    vertexShader: "varying vec3 w, n, e; void main() { vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; n = normalize(mat3(modelMatrix) * normal); e = cameraPosition - p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }",
    fragmentShader: `uniform vec3 ink; uniform float lo, hi; varying vec3 w, n, e;
    void main() { if (w.y < lo || w.y > hi) discard; float f = abs(dot(normalize(n), normalize(e))), rim = 1. - smoothstep(.16, .34, f), q = w.y / 6.5, d = abs(fract(q) - .5), l = smoothstep(.5 - fwidth(q) * 1.5, .5, d) * .8, tip = 1. - smoothstep(0., 3., hi - w.y); float a = max(max(rim, l), tip); if (a < .05) discard; gl_FragColor = vec4(ink, a);
    #include <colorspace_fragment>
    }`,
  });
}

/** A photographer's room: one big softbox above, a strip on each side, so glass and plastic have something to reflect. */
export function studioLight(gl: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene();
  room.background = new THREE.Color("#5c5c5e");
  const box = (w: number, h: number, at: [number, number, number], strength: number, color = "#fff") => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide }));
    m.position.set(...at);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  box(9, 7, [-2, 8, 3], 5.2, "#fff8ee");
  box(2.2, 9, [-9, 2.5, 3], 5);
  box(1.2, 8, [8.5, 2, 5], 3.2, "#f3f6ff");
  box(16, 5, [0, -6, 2], 0.7);
  box(5, 3, [3, 4, -9], 3.5);
  const pmrem = new THREE.PMREMGenerator(gl);
  const env = pmrem.fromScene(room, 0.025).texture;
  pmrem.dispose();
  return env;
}

/** A soft round spot that fades out: `inner` where it is even, stops as [at, colour]. */
export function spot(stops: [number, string][], inner = 0): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(128, 128, inner, 128, 128, 128);
  for (const [at, color] of stops) r.addColorStop(at, color);
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

export type Mood = {
  /** The screen is dark. */
  off: boolean;
  face: boolean;
  time: string;
  msg: string;
  happy: boolean;
  /** 1 = eyes open. */
  open: number;
  look: number;
  lookY: number;
  /** 0..1 while the software goes on. */
  progress: number | null;
};

/** What the bot's 320 × 240 screen shows: its eyes, the time, a message or the install. Redrawn only when something changed. */
export function screenPicture() {
  const W = 980;
  const H = 740;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  const family = () => getComputedStyle(document.documentElement).getPropertyValue("--font-geologica").trim() || "system-ui";
  const font = (px: number) => `600 ${px}px ${family()}, sans-serif`;
  let last = "";

  const eye = (x: number, y: number, w: number, h: number, open: number, happy: boolean) => {
    g.save();
    g.translate(x, y);
    if (happy) {
      g.lineWidth = w * 0.25;
      g.beginPath();
      g.arc(0, h * 0.16, w * 0.56, Math.PI * 1.1, Math.PI * 1.9);
      g.stroke();
    } else {
      const k = Math.max(16, h * open);
      const q = w * (1 + (1 - open) * 0.12);
      g.beginPath();
      g.roundRect(-q / 2, -k / 2, q, k, Math.min(q / 2, k / 2));
      g.fill();
    }
    g.restore();
  };
  const face = (s: Mood, cy: number, k: number) => {
    const dx = s.look * 62 * k;
    const dy = s.lookY * 44 * k;
    for (const q of [-1, 1]) eye(W / 2 + q * 200 * k + dx, cy + dy, 152 * k, 244 * k, s.open, s.happy);
    g.lineWidth = 23 * k;
    g.beginPath();
    g.arc(W / 2 + dx * 0.7, cy + dy + 122 * k, (s.happy ? 56 : 38) * k, Math.PI * 0.16, Math.PI * 0.84);
    g.stroke();
  };
  const bar = (w: number, alpha: number) => {
    g.globalAlpha = alpha;
    g.beginPath();
    g.roundRect(190, 410, w, 34, 17);
    g.fill();
  };
  const lines = (msg: string): string[] => {
    const out = [""];
    for (const word of msg.split(" ")) {
      const t = `${out.at(-1)} ${word}`.trim();
      if (g.measureText(t).width > 880 && out.at(-1)) out.push(word);
      else out[out.length - 1] = t;
    }
    return out.slice(0, 2);
  };

  return {
    texture,
    draw(s: Mood) {
      const key = JSON.stringify(s, (_, v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v));
      if (key === last) return;
      last = key;
      texture.needsUpdate = true;
      g.globalAlpha = 1;
      g.shadowBlur = 0;
      g.clearRect(0, 0, W, H);
      if (s.off) return;
      g.fillStyle = g.strokeStyle = "#c9f7de";
      g.lineCap = "round";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.shadowColor = "#7df0b566";
      g.shadowBlur = 26;
      if (s.progress !== null) {
        g.font = font(78);
        g.fillText(s.progress >= 1 ? "Ready" : "Installing", W / 2, 300);
        bar(600, 0.25);
        bar(Math.max(34, 600 * s.progress), 1);
      } else if (s.msg) {
        if (s.face) face(s, 212, 0.66);
        g.font = font(104);
        const y = s.face ? 540 : H / 2;
        lines(s.msg).forEach((l, i, all) => g.fillText(l, W / 2, y + (i - (all.length - 1) / 2) * 112, 940));
      } else if (s.face) {
        face(s, s.time ? 296 : 340, 1);
        if (s.time) {
          g.font = font(92);
          g.globalAlpha = 0.9;
          g.fillText(s.time, W / 2, 640);
        }
      } else {
        g.font = font(330);
        g.fillText(s.time, W / 2, H / 2 + 10, 940);
      }
    },
  };
}
