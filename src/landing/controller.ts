/**
 * What moves on the landing page: the sentence, the stage, the scroll and the build guide. React draws the page once
 * (Landing.tsx); everything here changes with every frame or key, so it works on the elements directly. Browser only.
 */
import { isScreen } from "@/catalog/roles";
import type { StyleId } from "@/model/ids";
import { PLASTICS } from "@/model/plastics";
import { BODY_FIGURES, printText } from "./figures";
import { html, one, type Html } from "./dom";
import { GALLERY, nameFor, OPENING } from "./gallery";
import { buildHref } from "./links";
import { loadMesh } from "./loadMesh";
import { readSentence, type Bot, type Hit, type HitKind, type Moment, type Reading } from "./reader";
import { sheetDialog } from "./sheetDialog";
import { createStage, type Show, type Spot, type Stage, type View } from "./stage/stage";
import { clamp, clockText, smooth } from "./stage/util";
import { css, mix, rgb, TONES, type Rgb } from "./tones";
import { count, does, piecesFor, pinName, POINTS_AT, sheetOf, timeOf, type Sheet, type SheetRow } from "./words";

type SceneName = "make" | "life" | "day" | "build";
type Phase = "idea" | "sketch" | "body" | "alive";
const PHASES: Phase[] = ["idea", "sketch", "body", "alive"];
const BUILD_LABEL = "Build it for real";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const wide = () => innerWidth > 860;
/** "10 pm" stays on one line. */
const glue = (t: string) => t.replace(/(\d) (am|pm)\b/gi, "$1\u00a0$2");
const plain = (t: string) => t.replace(/\u00a0/g, " ").trim();

/** A stage that draws nothing, where there is no 3D: the page still reads and still leads to the builder. */
function stageOrNone(make: () => Stage): Stage | null {
  try {
    return make();
  } catch {
    return null;
  }
}

/** Starts the page. `go` opens an address in the app. Returns what stops it. */
export function mountLanding(root: HTMLElement, go: (href: string) => void): () => void {
  const over = new AbortController();
  const { signal } = over;
  const on = { signal };
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const behavior: ScrollBehavior = still ? "auto" : "smooth";
  const $ = <T extends Element = HTMLElement>(q: string) => one<T>(q, root);
  const all = (q: string) => [...root.querySelectorAll<HTMLElement>(q)];

  const area = $<HTMLTextAreaElement>("textarea");
  const line = $(".lp-line");
  const mirror = $(".lp-mirror");
  const tip = $(".lp-tip");
  const goButton = $<HTMLButtonElement>("#go");
  const [big, clock, canvas, hold, header] = [$(".lp-big"), $(".lp-clock"), $<HTMLCanvasElement>(".lp-stage"), $(".lp-hold"), $("header")];
  const [life, day, build, more] = [$("#life"), $("#day"), $("#build"), $("#more")];
  const [beats, beatText, caption, press, steps, panel] = [$(".lp-beats"), $(".lp-beat"), $("#day h2"), $<HTMLButtonElement>(".lp-pill"), $("#build .lp-steps"), $(".lp-panel")];
  const solids = all(".lp-solid");

  let reading: Reading = readSentence(OPENING);
  let bot: Bot = reading.bot;
  let sheet: Sheet = sheetOf(reading.doc);
  let hits: Hit[] = [];
  let name = nameFor(OPENING);
  /** Set once the person has typed a name of their own. */
  let named = false;
  let scene: SceneName = "make";
  let last: SceneName | "" = "";
  let covered = false;
  let phase: Phase = "alive";
  /** The bot on screen is the one the sentence describes. */
  let made = true;
  /** Each start of a print cancels the one before. */
  let run = 0;
  let opening = true;
  /** The person went to the box, or wrote in it, during the opening: from then on the words are theirs. */
  let typed = area.value !== "" && plain(area.value) !== plain(OPENING);
  let hot = -1;
  type Thread = { part: Spot; from: () => HTMLElement | null; at: number; until?: number };
  let thread: Thread | null = null;

  const stage = stageOrNone(() =>
    createStage(canvas, {
      load: loadMesh,
      grab: hold,
      still,
      paused: () => covered,
      onDismiss: () => {
        if (scene !== "day" || !today.now) return;
        today.dismissed = today.now;
        dayText();
      },
    }),
  );
  root.dataset.stage = stage ? "on" : "none";

  const showOf = (r: Reading): Partial<Show> => ({
    style: r.bot.style,
    color: PLASTICS[r.bot.plastic],
    face: r.bot.face,
    clock: r.bot.clock || !r.bot.face,
    nod: r.bot.nod,
    button: r.bot.button,
    parts: r.doc.parts.map((p) => p.partId),
  });
  const looks = (r: Reading) => JSON.stringify(showOf(r));

  // ---------- the sentence ----------
  const SPOTS: Record<HitKind, Spot> = { clock: "face", nod: "neck", face: "face", silent: "body", colour: "body", body: "head", reminder: "button" };
  const ABOUT: Record<Exclude<HitKind, "reminder">, string> = {
    clock: "It shows the time on a 2.4-inch colour screen.",
    nod: "It nods on the screen. The nodding neck can't be built yet, so you can build it without.",
    face: "Its eyes blink and look around.",
    silent: "No buzzer, so it never makes a sound.",
    colour: "The colour is the plastic you print it in.",
    body: "This is the shape you print.",
  };
  const about = (h: Hit): string => (h.kind !== "reminder" ? ABOUT[h.kind] : h.moment ? `It says “${h.moment.text}” at ${timeOf(h.moment.min)}, ${h.moment.days}. Press the button to dismiss it.` : "");

  function paint() {
    const t = area.value;
    let at = 0;
    const out: Html[] = [];
    for (const h of hits) {
      out.push(html`${t.slice(at, h.at)}<i class="lp-w">${t.slice(h.at, h.end)}</i>`);
      at = h.end;
    }
    mirror.innerHTML = html`${out}${t.slice(at)}\u200b`.text;
    root.style.setProperty("--fs", t.length > 112 ? "clamp(17px,1.4vw,20px)" : "clamp(18px,1.56vw,23px)");
    root.style.setProperty("--fsm", t.length > 100 ? "17px" : "19px");
  }
  function talk() {
    const text = hot >= 0 ? about(hits[hot]) : reading.cant ?? (hits.length || !area.value.trim() ? "" : "Add a shape, a colour or something it should do.");
    tip.textContent = opening ? "" : text;
    tip.classList.toggle("lp-on", !!text && !opening);
  }
  function button() {
    goButton.disabled = phase === "alive" && !area.value.trim();
    goButton.textContent = phase === "sketch" ? "Sketching" : phase === "body" && stage?.printing ? `Printing ${stage.mm} mm` : made ? BUILD_LABEL : "Bring it to life";
    all(".lp-path li").forEach((l, i) => {
      const n = PHASES.indexOf(phase);
      l.classList.toggle("lp-on", i <= n);
      l.classList.toggle("lp-now", i === n);
    });
  }

  /** An idea becomes a sketch, the sketch becomes a body, the body wakes up. */
  async function make(ms = 2900) {
    const me = ++run;
    const going = () => me === run && scene === "make" && !signal.aborted;
    made = true;
    if (!still && stage) {
      stage.sleep();
      phase = "sketch";
      button();
      stage.sketch(1100);
      await wait(1250);
      if (going()) {
        phase = "body";
        stage.print(ms);
        while (stage.printing && going()) {
          button();
          await wait(50);
        }
      }
    }
    if (me === run && !signal.aborted) settle(scene === "make");
  }
  function settle(joy: boolean) {
    phase = "alive";
    stage?.stopPrint();
    button();
    if (!joy) return;
    stage?.joy(2000);
    if (bot.nod) stage?.nod();
  }

  function toBuilder() {
    go(buildHref({ say: plain(area.value), style: bot.style, color: PLASTICS[bot.plastic], name: named ? name : "" }));
  }

  function say(text: string, quiet = false) {
    const t = glue(text);
    if (area.value !== t) {
      const at = area.selectionStart;
      const mine = document.activeElement === area;
      area.value = t;
      if (mine) area.setSelectionRange(at, at);
    }
    const was = looks(reading);
    reading = readSentence(t.replace(/\u00a0/g, " "));
    bot = reading.bot;
    sheet = sheetOf(reading.doc);
    hits = reading.hits;
    hot = -1;
    thread = null;
    paint();
    void stage?.set(showOf(reading));
    if (!quiet && looks(reading) !== was) {
      made = false;
      stage?.joy();
    }
    talk();
    guide();
    aim();
    button();
  }

  /** Points at the word under the pointer: a line runs from it to the part of the bot it made. */
  function heat(i: number) {
    if (i === hot || opening) return;
    hot = i;
    const words = all(".lp-w");
    words.forEach((w, j) => w.classList.toggle("lp-hot", j === i));
    const h = hits[i];
    thread = h ? { part: SPOTS[h.kind], from: () => words[i], at: performance.now() } : null;
    if (h?.moment) stage?.say(h.moment.text, 2800);
    else if (h?.kind === "nod") stage?.nod();
    else if (h) stage?.joy();
    talk();
  }
  const wordAt = (e: MouseEvent) => all(".lp-w").findIndex((w) => [...w.getClientRects()].some((r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom));

  goButton.addEventListener("click", () => {
    if (phase !== "alive") return;
    if (made) return toBuilder();
    area.blur();
    void make();
  }, on);
  // The example makes way, so it can't end up between their words: half typed it goes, whole it is replaced by the first key.
  let entered = false;
  area.addEventListener("pointerdown", () => (entered = document.activeElement !== area), on);
  area.addEventListener("click", () => {
    if (entered && !typed) area.select();
    entered = false;
  }, on);
  area.addEventListener("focus", () => {
    if (!typed && !opening) area.select();
    if (!opening || typed) return;
    typed = true;
    area.value = "";
    hits = [];
    paint();
  }, on);
  area.addEventListener("input", () => {
    typed = true;
    say(area.value);
  }, on);
  area.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    e.preventDefault();
    if (!area.value.trim() || phase !== "alive") return;
    if (made) return toBuilder();
    area.blur();
    void make();
  }, on);
  area.addEventListener("click", (e) => heat(wordAt(e)), on);
  line.addEventListener("pointermove", (e) => e.pointerType === "mouse" && heat(wordAt(e)), on);
  line.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && heat(-1), on);

  // ---------- the opening: a sentence is typed, and the bot is printed from it ----------
  async function open() {
    const whole = readSentence(OPENING);
    let skip = still || !stage || location.hash.length > 1 || scrollY > 40;
    for (const k of ["pointerdown", "keydown", "wheel"]) addEventListener(k, () => (skip = true), { once: true, signal });
    const stop = () => skip || typed || signal.aborted;
    const pause = async (ms: number) => {
      const until = performance.now() + ms;
      while (!stop() && performance.now() < until) await wait(40);
    };
    const end = (joy: boolean) => {
      if (signal.aborted) return;
      opening = false;
      root.classList.remove("typing", "made");
      phase = "alive";
      stage?.stopPrint();
      if (!joy) stage?.wake();
      // Someone who went to the box meanwhile keeps their own words.
      say(typed ? area.value : OPENING, true);
      settle(joy);
    };
    stage?.clear();
    const dressed = stage?.set(showOf(whole)) ?? Promise.resolve();
    phase = "idea";
    button();
    while (!stop() && area.value.length < OPENING.length) {
      area.value = OPENING.slice(0, area.value.length + 1);
      hits = whole.hits.filter((h) => h.end <= area.value.length);
      paint();
      await wait(24);
    }
    // The pieces are usually here by now. When they can't be fetched, the words go on without them.
    const here = await Promise.race([dressed.then(() => true, () => false), wait(8000).then(() => false)]);
    if (stop() || !here || !stage) return end(false);
    await pause(350);
    root.classList.add("made");
    phase = "sketch";
    button();
    stage.sketch(1700);
    await pause(1900);
    if (stop()) return end(false);
    phase = "body";
    stage.print(3300);
    while (!stop() && stage.printing) {
      button();
      await wait(50);
    }
    end(!skip && !typed);
  }

  // ---------- from idea to alive, by scroll ----------
  const BEATS: [string, string, () => string][] = [
    ["Idea", "You describe it.", () => `“${plain(area.value) || "Build a desk robot…"}”`],
    ["Sketch", "Poiara designs it.", () => "It reads your description, chooses the parts and draws a body around them."],
    ["Body", "Your printer makes it.", () => `${count(piecesFor(reading.doc).length)} pieces, in ${bot.plastic}. Poiara prepares the files. You press print.`],
    ["Brain", "Poiara plans the electronics.", () => "Every wire has a place and the power is checked. You connect them one at a time."],
    ["Alive", "You bring it to life.", () => "Install the software from your browser and switch it on."],
  ];
  let beat = -1;
  let beatKey = "";
  beats.addEventListener("click", (e) => {
    const i = (e.target as Element).closest<HTMLElement>("[data-beat]")?.dataset.beat;
    if (i) scrollTo({ top: life.offsetTop + (life.offsetHeight - innerHeight) * ((+i + 0.62) / BEATS.length), behavior });
  }, on);
  beatText.addEventListener("click", (e) => {
    if ((e.target as Element).closest("[data-build]")) toBuilder();
  }, on);

  function story(q: number) {
    const n = BEATS.length;
    const i = Math.min(n - 1, Math.floor(q * n));
    const g = clamp(clamp(q * n - i) / 0.72);
    stage?.grow(i < 1 ? 0 : i > 1 ? 1 : g, i < 2 ? 0 : i > 2 ? 1 : clamp(g, 0.004, 1));
    void stage?.set({ wired: i === 3 ? Math.round(g * 8) : 8, bare: i < 3 });
    if (i !== beat) {
      if (i === 4) {
        stage?.wake();
        stage?.joy(2600);
        if (bot.nod) setTimeout(() => stage?.nod(), 500);
      } else stage?.sleep();
      beat = i;
    }
    const key = i + area.value;
    if (key === beatKey) return;
    beatKey = key;
    beats.innerHTML = html`${BEATS.map(([b], j) => html`<button data-beat="${j}" ${j === i ? html`aria-current="step"` : ""}>${b}</button>`)}`.text;
    beatText.innerHTML = html`<h2>${BEATS[i][1]}</h2><p>${BEATS[i][2]()}</p>${i === n - 1 ? html`<button class="lp-btn" data-build>${BUILD_LABEL}</button>` : ""}`.text;
  }

  // ---------- a day with it ----------
  const today = { min: 420, now: null as Moment | null, dismissed: null as Moment | null, telling: "" };
  /** The time of day at a point of the scroll. It stands still while the bot says something. */
  function dayAt(p: number): { min: number; now: Moment | null } {
    const says = bot.moments.slice(0, 3);
    const from = Math.min(420, ...says.map((m) => m.min - 30));
    const until = Math.max(1410, ...says.map((m) => Math.min(1439, m.min + 20)));
    const pause = 0.2;
    const moving = 1 - pause * says.length;
    const legs: { a: number; b: number; from: number; to: number; now: Moment | null }[] = [];
    let at = 0;
    let min = from;
    for (const m of says) {
      const w = ((m.min - min) / (until - from)) * moving;
      legs.push({ a: at, b: at + w, from: min, to: m.min, now: null }, { a: at + w, b: at + w + pause, from: m.min, to: m.min, now: m });
      at += w + pause;
      min = m.min;
    }
    legs.push({ a: at, b: 1, from: min, to: until, now: null });
    const s = legs.find((l) => p <= l.b) ?? legs[legs.length - 1];
    return { min: Math.round(s.from + (s.to - s.from) * clamp((p - s.a) / (s.b - s.a || 1))), now: s.now };
  }
  function dayText() {
    const { now, min, dismissed } = today;
    const done = !!now && dismissed === now;
    const offer = !bot.moments.length && min > 780;
    const quiet = bot.face ? "Late. Its face lights the desk." : "Late. Its clock lights the desk.";
    caption.textContent = now ? (done ? "Dismissed. Back to keeping you company." : "Right on time.") : offer ? "It could look out for you, too." : min < 540 ? "It’s up before you are." : min < 1020 ? "It keeps you company while you work." : min < 1230 ? "Evening. The room gets quiet." : quiet;
    press.textContent = now ? "Press its button" : "Remind me to stretch at 3 pm";
    press.classList.toggle("lp-off", now ? done || !bot.button : !offer);
  }
  press.addEventListener("click", () => {
    if (today.now) return stage?.press();
    const text = plain(area.value).replace(/[.,]+$/, "");
    say(text ? `${text} ${/\bthat\b/i.test(text) ? "and" : "that"} reminds me to stretch at 3 pm` : "Desk robot that reminds me to stretch at 3 pm", true);
    place();
  }, on);

  // ---------- the build guide ----------
  const STEPS = ["Buy", "Print", "Wire", "Install", "Meet"];
  const G = { step: 0, done: new Set<number>(), have: new Set<string>(), printed: new Set<string>(), wired: 0, install: 0, look: false };
  const buys = (): SheetRow[] => sheet.rows.filter((r) => POINTS_AT[r.id]);
  const screenWires = () => sheet.rows.find((r) => isScreen(r.id))?.wires ?? [];
  const row = (key: string | number, a: string, b: string, pressed: boolean, style = "") => html`<button class="lp-row" data-row="${key}" aria-pressed="${String(pressed)}" style="${style}"><i></i>${a}<span>${b}</span></button>`;
  const next = (text: string, ok = true) => html`<button class="lp-btn" data-next ${ok ? "" : html`disabled`}>${text}</button>`;

  const PAGES: (() => Html)[] = [
    () => html`<h2>Buy the parts.</h2>
      <p>These do the work. Power, wires and screws bring the full list to about $${Math.round(sheet.total)}.</p>
      <div class="lp-rows">${buys().map((r) => row(r.id, r.name, `$${r.price.toFixed(2)}`, G.have.has(r.id)))}</div>
      <div class="lp-go">${next("Next: print it")}<button class="lp-quiet" data-list>See every part and wire</button></div>`,
    () => html`<h2>Print it in ${bot.plastic}.</h2>
      <p>Poiara shapes the body around your parts. Printing takes ${printText(BODY_FIGURES[bot.style])}. That’s an estimate.</p>
      <div class="lp-rows lp-two">${piecesFor(reading.doc).map((p) => row(p.name, p.name, "", G.printed.has(p.name)))}</div>
      <div class="lp-go">${next("Next: wire it")}</div>`,
    () => {
      const wires = screenWires();
      const all = G.wired >= wires.length;
      const w = wires[G.wired];
      return html`<h2>${all ? "The screen is connected." : "Wire the screen."}</h2>
      <p>${all ? "Every part gets a page like this one." : `${count(wires.length)} wires, one at a time. ${G.wired ? "Now" : "Start with"} ${w.pin} to ${pinName(w.to)}.`}</p>
      <div class="lp-rows lp-two">${wires.map((x, i) => row(i, x.pin, pinName(x.to), i < G.wired, `--k:${x.color};--t:#fff`))}</div>
      <div class="lp-go">${next("Next: install", all)}${all ? "" : html`<button class="lp-quiet" data-all>Connect them all</button>`}</div>`;
    },
    () => html`<h2>${G.install >= 1 ? "It has its software." : "Plug it in. Click once."}</h2>
      <p>Your browser puts the software on over USB, with no extra program to set up. ${G.install >= 1 ? "" : "Here it’s a rehearsal, so press it and watch the screen."}</p>
      <div class="lp-go">${G.install >= 1 ? next("Next: meet it") : html`<button class="lp-btn" data-install ${G.install > 0 ? html`disabled` : ""}>${G.install > 0 ? "Installing" : "Try the install"}</button>`}</div>`,
    () => html`<h2>Say hello to</h2>
      <input class="lp-called" aria-label="Your robot’s name" maxlength="10" spellcheck="false" value="${name}">
      <p class="lp-does">${does(bot)}</p>
      <div class="lp-go"><button class="lp-btn" data-build>${BUILD_LABEL}</button><button class="lp-quiet" data-hello>Wake it up</button></div>`,
  ];
  function guide() {
    steps.innerHTML = html`${STEPS.map((n, i) => html`<button data-step="${i}" class="${G.done.has(i) ? "lp-ok" : ""}" ${i === G.step ? html`aria-current="step"` : ""}>${n}</button>`)}`.text;
    panel.innerHTML = PAGES[G.step]().text;
    pose();
  }
  /** What the stage shows for the step of the guide. */
  function pose() {
    if (scene !== "build") return;
    void stage?.set({ bare: G.step === 1, wired: G.step === 2 ? G.wired : G.step < 2 ? 0 : 8, progress: G.step === 3 && G.install > 0 ? G.install : null });
    aim();
  }
  function toStep(n: number) {
    G.step = n;
    G.look = false;
    thread = null;
    guide();
    stage?.stopPrint();
    if (n === 1) stage?.print(5200);
    if (n === 4) stage?.sleep();
    else stage?.wake();
  }
  function tick(key: string) {
    let at: Spot | undefined;
    if (G.step === 2) {
      if (+key === G.wired) G.wired++;
      else if (+key === G.wired - 1) G.wired--;
    } else {
      const set = G.step ? G.printed : G.have;
      if (!set.delete(key)) set.add(key);
      G.look = true;
      at = G.step ? piecesFor(reading.doc).find((p) => p.name === key)?.at : POINTS_AT[key as SheetRow["id"]];
    }
    guide();
    const now = () => panel.querySelector<HTMLElement>(`[data-row="${CSS.escape(key)}"]`);
    now()?.focus({ preventScroll: true });
    if (at) thread = { part: at, from: now, at: performance.now(), until: performance.now() + 2200 };
  }
  async function rehearse() {
    G.install = 0.01;
    guide();
    const from = performance.now();
    while (G.install < 1 && G.step === 3 && !signal.aborted) {
      await wait(60);
      G.install = clamp((performance.now() - from) / 3200, 0.01, 1);
      void stage?.set({ progress: G.install });
    }
    if (G.install < 1) G.install = 0;
    else stage?.pop();
    if (!signal.aborted) guide();
  }
  const dialog = sheetDialog($<HTMLDialogElement>("#plan"), signal);
  steps.addEventListener("click", (e) => {
    const s = (e.target as Element).closest<HTMLElement>("[data-step]")?.dataset.step;
    if (s) toStep(+s);
  }, on);
  panel.addEventListener("click", async (e) => {
    const d = (e.target as Element).closest("button")?.dataset;
    if (!d) return;
    if ("next" in d) {
      G.done.add(G.step);
      toStep(G.step + 1);
      one("h2", panel).scrollIntoView({ block: "nearest" });
    } else if (d.row !== undefined) tick(d.row);
    else if ("all" in d) {
      while (G.wired < screenWires().length && G.step === 2 && !signal.aborted) {
        G.wired++;
        guide();
        await wait(still ? 0 : 240);
      }
    } else if ("list" in d) dialog.open(sheet, plain(area.value));
    else if ("install" in d) await rehearse();
    else if ("build" in d) toBuilder();
    else if ("hello" in d) {
      G.done.add(4);
      stage?.wake();
      stage?.pop();
      await wait(500);
      stage?.say(`Hi, I'm ${name || "new here"}`, 4200);
    }
  }, on);
  panel.addEventListener("input", (e) => {
    if (!(e.target instanceof HTMLInputElement)) return;
    name = e.target.value.trim();
    named = true;
  }, on);
  $("[data-top]").addEventListener("click", () => {
    scrollTo({ top: 0, behavior });
    setTimeout(() => {
      area.focus({ preventScroll: true });
      area.select();
    }, still ? 0 : 900);
  }, on);

  // ---------- the camera ----------
  function aim() {
    if (!stage) return;
    const W = wide();
    const tall = bot.style === "retro-tv" && stage.apart < 0.4 ? 1.13 : 1;
    let v: Partial<View> & { dist: number; y: number };
    let apart = 0;
    let bed = true;
    if (scene === "make") {
      const small = innerHeight <= 760;
      v = W ? { dist: 1060, x: 0, oy: 0.05, y: 72, tilt: 0.2, yaw: -0.36 } : { dist: small ? 2050 : 1820, x: 0, oy: small ? -0.035 : -0.065, y: 72, tilt: 0.2, yaw: -0.32 };
    } else if (scene === "day") {
      bed = false;
      v = W ? { dist: 900, x: 0, oy: 0.165, y: 72, tilt: 0.1, yaw: -0.14 + (today.min - 900) / 2600 } : { dist: 1280, x: 0, oy: -0.035, y: 72, tilt: 0.1, yaw: -0.1 };
    } else if (scene === "life") {
      apart = beat === 3 ? 1 : 0;
      bed = beat !== 3;
      const near = apart ? { dist: 1130, y: 126, tilt: 0.2, yaw: -0.46 } : { dist: beat === 4 ? 910 : beat === 2 ? 1240 : 1020, y: beat === 2 ? 98 : 84, tilt: 0.2, yaw: beat === 4 ? -0.24 : -0.4 };
      v = W ? { ...near, x: 0.225, oy: 0.045 } : { ...near, x: 0, oy: -0.13, dist: near.dist * 1.9 };
    } else {
      const s = G.step;
      apart = [1, G.look ? 1 : 0, 1, 0, 0][s];
      bed = s !== 0 && s !== 2 && !(s === 1 && apart);
      const near = [
        { dist: 1110, y: 126, tilt: 0.2, yaw: -0.52 },
        apart ? { dist: 1090, y: 126, tilt: 0.16, yaw: 0.42 } : { dist: 1170, y: 98, tilt: 0.2, yaw: -0.4 },
        { dist: 1080, y: 126, tilt: 0.24, yaw: 0.72 },
        { dist: 1010, y: 84, tilt: 0.17, yaw: -0.2 },
        { dist: 1010, y: 84, tilt: 0.17, yaw: -0.3 },
      ][s];
      v = W ? { ...near, x: 0.225, oy: 0.035 } : { ...near, x: 0, oy: -0.275, dist: near.dist * [2, 2, 2.4, 2.2, 2.2][s] };
    }
    if (W && scene !== "day") v.dist *= Math.max(1, 1.57 / (innerWidth / innerHeight));
    v.dist *= tall;
    if (tall > 1) v.y += 12;
    stage.view(v);
    stage.explode(apart);
    stage.bed(bed);
  }

  // ---------- where the scroll is ----------
  const BARS: [string, string?, string?][] = [["#why", "#fff", "#1d1f24"], ["#life"], ["#day"], ["#build"], ["#more", "#1d1f24", "#f4efe6"], ["#ask", "#fff", "#1d1f24"], ["#kit", "#fff", "#1d1f24"], [".lp-end"]];
  const bars = BARS.map(([q, back, ink]) => ({ id: q, e: $(q), back, ink }));
  function place() {
    const h = innerHeight;
    const [b, d, l] = [build, day, life].map((e) => e.getBoundingClientRect());
    scene = b.top < h * 0.62 ? "build" : d.top < h * 0.62 ? "day" : l.top < h * 1.08 ? "life" : "make";
    covered = solids.some((s) => {
      const r = s.getBoundingClientRect();
      return r.top <= 0 && r.bottom >= h;
    }) || more.getBoundingClientRect().top <= 0;
    const up = scene === "make" ? -Math.min(scrollY, h * 1.2) : 0;
    for (const e of [big, canvas, hold]) e.style.transform = up ? `translateY(${up}px)` : "";

    const bar = bars.findLast((x) => x.e.getBoundingClientRect().top <= (x.id === ".lp-end" ? 72 : 34));
    header.classList.toggle("lp-on", scrollY > 4);
    header.style.setProperty("--hb", bar?.back ?? "var(--field)");
    header.style.setProperty("--hi", bar?.ink ?? "var(--ink)");
    for (const a of header.querySelectorAll("nav a")) {
      if (a.getAttribute("href") === bar?.id) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    }

    if (scene === "day") {
      const was = today.now;
      Object.assign(today, dayAt(clamp(-d.top / (d.height - h))));
      void stage?.set({ min: today.min });
      if (today.now !== was || last !== "day") today.dismissed = null;
      const want = today.now && today.dismissed !== today.now ? today.now.text : "";
      if (want !== today.telling || last !== "day") {
        today.telling = want;
        if (want) stage?.say(want, 9e8);
        else stage?.hush();
      }
      clock.textContent = clockText(today.min);
      dayText();
    }
    if (scene !== last) {
      root.dataset.scene = scene;
      const from = last;
      last = scene;
      if (from === "life") {
        stage?.free();
        beat = -1;
        void stage?.set({ wired: 8, bare: false });
        stage?.wake();
      }
      if (from === "make" && !opening) {
        run++;
        settle(false);
      }
      if (from === "day") {
        void stage?.set({ min: null });
        stage?.hush();
        today.telling = "";
      }
      if (from === "build") {
        void stage?.set({ wired: 8, progress: null, bare: false });
        if (G.step === 4) stage?.wake();
      }
      if (!opening) {
        thread = null;
        heat(-1);
      }
      if (scene === "build") {
        pose();
        if (G.step === 4 && !G.done.has(4)) stage?.sleep();
      }
    }
    if (scene === "life") story(clamp(-l.top / (l.height - h)));
    aim();
  }

  // ---------- the room: its colour follows the plastic, and the day ----------
  const first = TONES[bot.plastic];
  const room = { wall: rgb(first.wall), ink: rgb(first.ink), deep: rgb(first.deep), night: 0, clock: 0 };
  let before = performance.now();
  const wire = $<SVGSVGElement>(".lp-thread");
  const [path, dot] = [one<SVGPathElement>("path", wire), one<SVGCircleElement>("circle", wire)];
  const set = (k: string, v: string) => root.style.setProperty(k, v);
  const SUNSET: Rgb = [255, 128, 84];
  const NIGHT: Rgb = [10, 9, 30];

  function paintRoom(t: number) {
    const k = still ? 1 : 1 - Math.exp((-(t - before) / 1000) * 5.5);
    before = t;
    const tone = TONES[bot.plastic];
    const night = scene === "day" ? smooth(clamp((today.min - 1080) / 190)) : 0;
    room.wall = mix(room.wall, rgb(tone.wall), k);
    room.ink = mix(room.ink, rgb(tone.ink), k);
    room.deep = mix(room.deep, rgb(tone.deep), k);
    room.night += (night - room.night) * k;
    room.clock += ((scene === "day" ? 1 : 0) - room.clock) * k;
    const dusk = Math.sin(Math.PI * clamp(room.night)) * 0.55;
    const wall = mix(mix(room.wall, SUNSET, dusk * 0.7), mix(room.deep, NIGHT, 0.86), smooth(room.night));
    set("--field", css(wall));
    set("--ink", css(room.night > 0.5 ? mix(room.wall, [255, 255, 255], 0.82) : room.ink));
    set("--deep", css(mix(mix(room.wall, room.deep, 0.55), mix(room.wall, wall, 0.55), room.night)));
    // White plastic is too pale for words on the white text bar.
    const pale = bot.plastic === "white";
    set("--spot", pale ? "#4a3f2b" : tone.wall);
    set("--spoti", pale ? "#ffffff" : tone.ink);
    document.documentElement.style.background = css(wall);
    clock.style.opacity = String(room.clock);
    clock.style.transform = `translateY(${(1 - room.clock) * 60}px)`;
    stage?.view({ night });
    stage?.ink(room.ink);
  }
  /** The line from a word, or a row of the guide, to the bot. */
  function paintThread(t: number) {
    const from = thread?.from();
    const shown = thread && from && t >= thread.at && (!thread.until || t < thread.until) && wide() && phase === "alive" && (scene === "make" || scene === "build");
    const rects = shown ? from.getClientRects() : null;
    const r = rects?.[rects.length - 1];
    const a = shown ? stage?.at(thread!.part) : null;
    if (!r || !a || r.bottom < 0 || r.top > innerHeight) {
      wire.style.opacity = "0";
      return;
    }
    if (scene === "make") {
      a.y -= scrollY;
      const [x, y] = [r.left + r.width / 2, r.top - 2];
      const b = Math.max(40, (y - a.y) * 0.5);
      const far = Math.abs(x - a.x) > 130;
      path.setAttribute("d", `M${x} ${y}C${x} ${y - b},${far ? a.x + (x - a.x) * 0.7 : a.x} ${far ? a.y : a.y + b},${a.x} ${a.y}`);
    } else {
      const [x, y] = [r.right + 12, r.top + r.height * 0.5];
      const b = Math.max(60, (a.x - x) * 0.5);
      path.setAttribute("d", `M${x} ${y}C${x + b} ${y},${a.x - b} ${a.y},${a.x} ${a.y}`);
    }
    const length = path.getTotalLength();
    const g = still ? 1 : smooth(clamp((t - thread!.at) / 480));
    path.style.strokeDasharray = String(length);
    path.style.strokeDashoffset = String(length * (1 - g));
    dot.setAttribute("cx", String(a.x));
    dot.setAttribute("cy", String(a.y));
    dot.style.opacity = g > 0.97 ? "1" : "0";
    wire.style.opacity = "1";
  }
  const paintFrame = (t: number) => {
    paintRoom(t);
    paintThread(t);
  };
  let raf = 0;
  if (stage) stage.onFrame(paintFrame);
  else {
    const loop = (t: number) => {
      paintFrame(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  }

  addEventListener("scroll", place, { passive: true, signal });
  addEventListener("resize", place, on);
  window.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || opening || (scene !== "make" && scene !== "build")) return;
    const a = stage?.at("face");
    if (a) stage?.look(clamp((e.clientX - a.x) / 420, -1, 1), clamp((e.clientY - a.y) / 420, -1, 1), 1400);
  }, { passive: true, signal });

  // ---------- six more, photographed when you get near them ----------
  const tiles = all(".lp-tile");
  more.addEventListener("click", (e) => {
    const g = GALLERY[Number((e.target as Element).closest<HTMLElement>(".lp-tile")?.dataset.i ?? NaN)];
    if (!g) return;
    if (!named) name = g.name;
    say(g.say, true);
    scrollTo({ top: 0, behavior });
    setTimeout(() => void make(2600), still ? 0 : 700);
  }, on);
  const near = new IntersectionObserver(async (seen) => {
    if (!seen.some((x) => x.isIntersecting)) return;
    near.disconnect();
    const camera = stage && stageOrNone(() => createStage(document.createElement("canvas"), { load: loadMesh, still: true, paused: () => true }));
    if (!camera) return;
    try {
      for (const [i, tile] of tiles.entries()) {
        const r = readSentence(GALLERY[i].say);
        const tv = r.bot.style === "retro-tv";
        const view = { dist: tv ? 1130 : 1020, y: tv ? 88 : 74, oy: 0.1, tilt: 0.2, yaw: i % 2 ? 0.34 : -0.36 };
        const moment = r.bot.moments[0];
        for (const mood of [{}, { happy: true, msg: moment?.text }]) {
          if (signal.aborted) return;
          const img = new Image();
          img.alt = "";
          const from = performance.now();
          img.src = await camera.photo(showOf(r), { w: 760, h: 882, view, min: moment?.min ?? 545, shots: 8, ...mood });
          tile.querySelector(".lp-shots")?.append(img);
          // The page gets twice as long as the picture took.
          await wait(clamp((performance.now() - from) * 2, 30, 4000));
        }
      }
    } catch {
      // the pieces couldn't be fetched: the tiles keep their words
    } finally {
      camera.end(true);
    }
  }, { rootMargin: "180% 0px" });
  near.observe(more);

  say(area.value, true);
  place();
  stage?.jump({ dist: wide() ? 1060 : 1820, x: 0, y: 72, oy: wide() ? 0.05 : -0.065, tilt: 0.2, yaw: -0.36 });
  void open();

  return () => {
    over.abort();
    near.disconnect();
    cancelAnimationFrame(raf);
    stage?.end();
    document.documentElement.style.background = "";
    area.value = "";
    root.classList.add("typing");
    for (const t of tiles) t.querySelector(".lp-shots")?.replaceChildren();
  };
}
