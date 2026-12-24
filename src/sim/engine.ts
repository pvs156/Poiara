/**
 * The simulator: (settings, behavior, script) → everything the bot does, on a virtual clock. Pure: it reads no clock,
 * sets no timers and uses no chance, so the same input always gives the same timeline.
 *
 * It follows the firmware step by step (firmware/poiara/poiara.ino, mod_behavior.h, mod_reminders.h, mod_button.h,
 * mod_buzzer.h, mod_display.h, mod_wifi.h, mod_mic.h); which rules fire comes from rulesFiring, the one evaluator.
 * tests/v1/g/parity.test.ts runs the same scripts through the real firmware files and compares the events.
 *
 * Simplified: the bot already knows its Wi-Fi network; joining it and setting the clock take a fixed few seconds, and the bot reacts on the exact second a
 * minute starts, where a real one can be a second late. The clock is local time without daylight-saving changes.
 */
import { describeAction } from "@/behavior/describe";
import { behaviorHash } from "@/behavior/image";
import { rulesFiring, type FiredState, type FiringMoment } from "@/behavior/eval";
import { DAY_MINUTES, dueAt, inQuietHours, toHhMm, toMinutes } from "@/behavior/schedule";
import type { BotSettings } from "@/firmware/settings";
import type { Behavior } from "@/model/v1/behavior";
import type { SimEvent } from "@/model/v1/sim";
import type { BotKit, BotState, Fx, ScreenView, SimEntry, SimStart, Timeline, TraceEvent } from "./types";

export const MINUTE_MS = 60_000;
export const DAY_MS = DAY_MINUTES * MINUTE_MS;
export const DEFAULT_START: SimStart = { day: 1, time: "08:55" };

/** From power to a running bot, with Wi-Fi. A real one takes a few seconds, more on a slow network. */
export const BOOT_MS = 3000;
/** From running to a set clock. */
export const SYNC_MS = 2000;
/** From Wi-Fi that is back to a bot that is on it again. A real one tries every few seconds at first, then once a minute (wifi_core.h). */
export const REJOIN_MS = 15_000;
/** The press is a hold from here on, on a bot with voice (HOLD_MS in mod_button.h). */
export const HOLD_MS = 400;
export const PRESS_MS = 100;
export const TALK_MS = 1500;
const MAX_TALK_MS = 8000;
/** Anything shorter is a slip, not a question (talk_stop in mod_mic.h). */
const MIN_TALK_MS = 250;
const REPLY_MS = 2000;
const STATUS_MS = 8000;
const ALARM_MS = 60_000;
const PAGE_MS = 4000;
const SMILE_MS = 1400;
const NOD_STEP_MS = 280;
const MAX_REMINDERS = 20;

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Before the script begins: the bot is off, in reach of a Wi-Fi network. */
export const EMPTY: BotState = { power: "off", wifi: true, online: false, clockSet: false, status: null, listening: false, alert: null, nodSince: null, smileUntil: 0, drawnSmileUntil: 0, reminders: [] };

export function kitOf(s: BotSettings): BotKit {
  const on = (id: BotSettings["features"][number]) => s.features.includes(id);
  const speaker = !!s.pins.amp;
  return {
    screen: s.display ?? null,
    clock: on("clock") || on("voice"),
    face: on("face"),
    sound: speaker ? "speaker" : on("alarm-sound") && s.pins.buzzer >= 0 ? "buzzer" : null,
    alarmSound: on("alarm-sound"),
    button: (on("dismiss-button") || on("voice")) && s.pins.button >= 0,
    nod: on("nod") && s.pins.servo >= 0 ? { min: s.nod.min, max: s.nod.max } : null,
    reminders: on("reminders") || on("voice"),
    speech: on("speech") && speaker,
    voice: on("voice") && !!s.pins.mic && s.pins.button >= 0,
    blink: Math.max(1, s.blink),
  };
}

/** The bot's clock at a moment of the simulation, whether or not the bot knows the time yet. */
export function clockAt(t: { start: SimStart }, ms: number): { weekday: number; minute: number; day: number; time: string; stamp: string } {
  const wall = t.start.day * DAY_MS + toMinutes(t.start.time) * MINUTE_MS + ms;
  const day = Math.floor(wall / DAY_MS);
  const minute = Math.floor((wall % DAY_MS) / MINUTE_MS);
  const weekday = day % 7;
  const second = String(Math.floor((wall % MINUTE_MS) / 1000)).padStart(2, "0");
  return { weekday, minute, day, time: toHhMm(minute), stamp: `${DAYS[weekday]} ${toHhMm(minute)}:${second}` };
}

const quietAt = (t: { start: SimStart; behavior: Behavior }, s: BotState, ms: number) => s.clockSet && inQuietHours(t.behavior.quietHours, clockAt(t, ms).minute);

/** behavior_quiet_now() and the two alarm loops: whether the alarm is ringing. */
function ringing(t: { start: SimStart; behavior: Behavior; kit: BotKit }, s: BotState, ms: number): boolean {
  const a = s.alert;
  if (!a || ms - a.since >= ALARM_MS || !t.kit.sound) return false;
  if (a.rule ? !a.alarm || (!a.asked && quietAt(t, s, ms)) : quietAt(t, s, ms)) return false;
  return t.kit.alarmSound || a.alarm;
}

/** "9:05 AM", the way the voice reply says it (worker/src/intent.ts). */
const clock12 = (minute: number) => `${Math.floor(minute / 60) % 12 || 12}:${String(minute % 60).padStart(2, "0")} ${minute < 720 ? "AM" : "PM"}`;
const listed = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);

export function simulate(settings: BotSettings, designBehavior: Behavior | undefined, script: SimEvent[], opts: { start?: SimStart; until: number }): Timeline {
  const start = opts.start ?? DEFAULT_START;
  const kit = kitOf(settings);
  // Only what the settings image holds reaches the bot: rules that are off or can't run were left out of it.
  const sent = new Set((settings.beh?.r ?? []).map((r) => r.i));
  const ruleNumbers = Object.fromEntries((designBehavior?.rules ?? []).map((r, i) => [r.id, i + 1]));
  const behavior: Behavior = { rules: (designBehavior?.rules ?? []).filter((r) => r.on && sent.has(r.id)), ...(settings.beh?.q && designBehavior?.quietHours ? { quietHours: designBehavior.quietHours } : {}) };
  const t: Timeline = { start, kit, behavior, rulesHash: behaviorHash(settings.beh), ruleNumbers, script, until: opts.until, entries: [], frames: [{ ms: 0, state: EMPTY }] };

  let now = 0;
  let s = EMPTY;
  const set = (patch: Partial<BotState>) => {
    s = { ...s, ...patch };
    const last = t.frames[t.frames.length - 1];
    if (last.ms === now) last.state = s;
    else t.frames.push({ ms: now, state: s });
  };
  const add = (kind: SimEntry["kind"], text: string, more: Partial<SimEntry> = {}) => void t.entries.push({ ms: now, kind, text, ...more });
  const stamped = <T extends object>(event: T): T & { d?: number; t?: string } => {
    if (!s.clockSet) return event;
    const c = clockAt(t, now);
    return { ...event, d: c.weekday, t: c.time };
  };
  const trace = (event: TraceEvent) => ({ trace: stamped(event) });
  const fx = (kind: SimEntry["kind"], text: string, what: Fx) => add(kind, text, { fx: what });
  const status = (text: string) => set({ status: { text, until: now + STATUS_MS } });

  // ---- Things that happen later. Switching the bot off cancels them. ----
  let power = 0;
  let order = 0;
  const later: { ms: number; order: number; power: number; run: () => void }[] = [];
  const after = (ms: number, run: () => void) => {
    later.push({ ms: now + ms, order: order++, power, run });
    later.sort((a, b) => a.ms - b.ms || a.order - b.order);
  };

  /** When each rule last ran. The bot remembers it with the power off. */
  const fired: FiredState = {};

  // ---- Outputs ----
  const nod = () => {
    set({ nodSince: now });
    fx("motion", "The head nods.", "nod");
  };
  /** gesture(): the head nods, or on a body without a neck the face smiles. */
  const gesture = () => {
    if (kit.nod) return nod();
    set({ smileUntil: now + SMILE_MS });
    if (kit.face && kit.screen) fx("motion", "The face smiles.", "smile");
  };
  const speak = (text: string) => add("voice", `Would say: "${text}"`, { speech: text, simulatedReply: true });

  const stopAlert = (text: string) => {
    set({ alert: null });
    add("alert", text, trace({ name: "alert.stop" }));
  };
  /** An alert rings for a minute, and on a bot without a button a rule's alert then goes by itself. */
  const minuteOfAlert = () => {
    const mine = s.alert!.since;
    after(ALARM_MS, () => {
      if (s.alert?.since !== mine) return;
      if (ringing(t, s, now - 1)) add("sound", `The alarm stops after a minute. The ${s.alert.pages.length ? "message" : "alert"} stays${kit.button ? " until the button is pressed" : ""}.`);
      if (s.alert.rule && !kit.button) stopAlert("The message leaves the screen after a minute: this bot has no button.");
    });
  };

  /** beh_run() in mod_behavior.h: everything this event, or this minute, fires. */
  const runRules = (event: FiringMoment["event"]): boolean => {
    const c = clockAt(t, now);
    const at: FiringMoment = s.clockSet ? { weekday: c.weekday, minute: c.minute, day: c.day, event } : { weekday: 0, minute: -1, day: 0, event };
    const firing = rulesFiring(behavior, at, fired);
    if (!firing.length) return false;
    if (!event) for (const f of firing) fired[f.ruleId] = { day: c.day, minute: c.minute };
    const hushed = event === "reminder" && quietAt(t, s, now);
    for (const f of firing) add("rule", `Rule ${ruleNumbers[f.ruleId]} runs: ${listed(f.actions.map(describeAction))}${hushed ? " (quiet hours: no sound or motion)" : ""}.`, trace({ name: "beh.fire", rule: f.ruleId }));
    const actions = firing.flatMap((f) => f.actions);
    // Not at start-up: the clock is not set then, so it could be the middle of the night.
    const say = kit.speech && event !== "startup" && !quietAt(t, s, now);
    const pages = [...new Set(actions.flatMap((a) => (a.kind === "message" ? [a.text] : [])))];
    const alarm = actions.some((a) => a.kind === "sound" && a.sound === "alarm");
    const happy = actions.some((a) => a.kind === "happy");
    if (pages.length || alarm) {
      if (s.alert && !s.alert.rule) {
        // A reminder that is showing keeps its words: the rule's text takes turns with them. An alarm starts the
        // alert's minute of sound again: the reminder's own may be long over.
        const again = alarm && s.alert.since !== now;
        set({ alert: { ...s.alert, since: alarm ? now : s.alert.since, alarm: s.alert.alarm || alarm, face: s.alert.face || happy, pages: [...new Set([...s.alert.pages, ...pages])] } });
        const shown = kit.screen && pages.length ? `The screen shows ${listed(pages.map((p) => `"${p}"`))} in turn with the reminder` : "";
        const sounds = alarm && ringing(t, s, now);
        if (shown || sounds) add("alert", shown ? `${shown}${sounds ? ", and the alarm sounds" : ""}.` : "The alarm sounds.");
        if (again) minuteOfAlert();
      } else {
        set({ alert: { since: now, rule: true, alarm, asked: event === "button" || event === "startup", startup: event === "startup", face: happy, pages } });
        const text = pages[0] ?? "";
        const shown = !kit.screen ? "" : text ? `The screen shows "${text}"` : "The screen shows an alarm";
        const sounds = ringing(t, s, now) ? "the alarm sounds" : "";
        // The sound of a start-up rule comes at once, its words after the bot's address (viewAt).
        const waits = shown && event === "startup" && s.online ? `${shown} ${STATUS_MS / 1000} seconds later, after the Wi-Fi message` : "";
        const what = waits ? (sounds ? `${sounds}, and ${waits[0].toLowerCase()}${waits.slice(1)}` : waits) : [shown, sounds].filter(Boolean).join(" and ") || "An alert starts";
        add("alert", `${what[0].toUpperCase()}${what.slice(1)}.`, trace({ name: "alert.start", from: "rule", text, sound: alarm }));
        minuteOfAlert();
      }
    } else if (happy) {
      if (s.alert) set({ alert: { ...s.alert, face: true } });
      set(kit.face ? { smileUntil: now + SMILE_MS } : { drawnSmileUntil: now + SMILE_MS });
      if (kit.screen) fx("motion", "The face smiles.", "smile");
    }
    if (kit.nod && actions.some((a) => a.kind === "nod")) nod();
    if (say && pages.length) {
      fx("sound", "It plays a chime.", "chime");
      pages.forEach(speak);
    } else if (kit.sound && actions.some((a) => a.kind === "sound" && a.sound === "chime")) fx("sound", "It plays a chime.", kit.sound === "speaker" ? "chime" : "beeps");
    return true;
  };

  /** alert_start() in poiara.ino: a reminder someone added on the bot goes off. */
  const remind = (text: string) => {
    const quiet = quietAt(t, s, now);
    set({ alert: { since: now, rule: false, alarm: false, asked: false, face: false, pages: [text] } });
    add("reminder", `Reminder: "${text}"${quiet ? ". Quiet hours: it shows without sound or motion." : ""}`, trace({ name: "alert.start", from: "reminder", text, sound: !quiet }));
    if (!quiet) {
      gesture();
      if (kit.speech) {
        fx("sound", "It plays a chime.", "chime");
        speak(text);
      }
    }
    minuteOfAlert();
    runRules("reminder");
  };

  /** One pass of the loop's once-a-second checks: reminders first, then the timed rules. */
  const check = () => {
    if (s.power !== "on" || !s.clockSet) return;
    const c = clockAt(t, now);
    const due = s.reminders.filter((r) => toMinutes(r.time) === c.minute);
    if (due.length) {
      // Used up. The next one for this minute waits for the next pass.
      set({ reminders: s.reminders.filter((r) => r !== due[0]) });
      remind(due[0].text);
      if (due.length > 1) after(1000, check);
    }
    runRules(null);
  };

  const setClock = () => {
    if (s.power !== "on" || !s.online || !s.wifi || s.clockSet || !kit.clock) return;
    set({ clockSet: true });
    add("clock", "The clock is set.");
    check();
  };

  /** Whether the bot has shown its address since it started: it fills the screen once, not after every outage. */
  let told = false;
  const joined = () => {
    set({ online: true });
    if (kit.screen && !told) status("Connected! Open http://poiara-xxxx.local");
    told = true;
    after(SYNC_MS, setClock);
  };
  const rejoin = () => {
    if (s.power !== "on" || !s.wifi || s.online) return;
    joined();
    add("wifi", "The bot is on Wi-Fi again.");
  };

  const started = () => {
    const n = behavior.rules.length;
    set({ power: "on" });
    add("power", `The bot is ${s.online ? "on Wi-Fi and running" : "running without Wi-Fi"}${designBehavior?.rules.length ? `, with ${n || "no"} rule${n === 1 ? "" : "s"}` : ""}.`, trace({ name: "boot", rules: n, ...(t.rulesHash ? { hash: t.rulesHash } : {}) }));
    const before = s.nodSince;
    runRules("startup");
    if (kit.nod && s.nodSince === before) nod(); // the hello every bot with a servo gives (setup_nod)
  };

  const powerOn = () => {
    if (s.power !== "off") return add("power", "Power on: nothing happens, the bot is already on.");
    power++;
    add("power", "Power on. The bot starts.");
    set({ power: "starting", online: false });
    if (kit.screen) status("Hello! Poiara is waking up...");
    if (behavior.rules.some((r) => r.when.kind === "startup")) add("rule", "A start-up rule replaces the usual greeting.");
    else if (kit.sound === "speaker") fx("sound", "It greets with a chime.", "chime");
    else if (kit.sound) fx("sound", "It greets with two beeps.", "beeps");
    told = false;
    after(BOOT_MS, () => {
      set({ status: null });
      if (s.wifi) joined();
      else add("wifi", "No Wi-Fi. The bot runs without it and keeps trying to join.");
      started();
    });
  };
  const powerOff = () => {
    if (s.power === "off") return add("power", "Power off: nothing happens, the bot is already off.");
    power++;
    set({ ...EMPTY, wifi: s.wifi, reminders: s.reminders });
    add("power", "Power off.");
  };

  const wifi = (on: boolean) => {
    if (s.wifi === on) return add("wifi", `Wi-Fi ${on ? "on" : "off"}: nothing changes.`);
    set({ wifi: on });
    if (s.power === "off") return add("wifi", `Wi-Fi goes ${on ? "on" : "off"}.`);
    if (!on) {
      set({ online: false });
      return add("wifi", `Wi-Fi goes off.${s.clockSet ? " The bot keeps the time by itself, and keeps trying to join." : ""}`);
    }
    add("wifi", s.power === "on" ? "Wi-Fi comes back. The bot joins it by itself within a minute." : "Wi-Fi comes back.");
    if (s.power === "on") after(REJOIN_MS, rejoin);
  };

  const talk = (held: number) => {
    after(HOLD_MS, () => {
      if (!s.online) {
        status("Voice needs Wi-Fi and an install from Poiara.");
        return add("voice", 'Button held to talk. The screen says "Voice needs Wi-Fi and an install from Poiara."');
      }
      const spoken = Math.min(held - HOLD_MS, MAX_TALK_MS);
      status("Listening...");
      set({ listening: true });
      add("voice", "Button held: the bot listens.");
      after(spoken, () => {
        set({ listening: false });
        if (spoken < MIN_TALK_MS) return add("voice", "Too short to be a question. Hold the button a little longer.");
        status("Thinking...");
        after(REPLY_MS, () => {
          const said = !s.clockSet && s.wifi ? "Still setting the clock. Try again in a minute." : !s.wifi ? "I couldn't reach Poiara. Check the Wi-Fi." : null;
          if (said) {
            status(said);
            return add("voice", `The screen says "${said}"`);
          }
          const answer = `It's ${clock12(clockAt(t, now).minute)}.`;
          status(answer);
          add("voice", `You ask "What time is it?" Would say: "${answer}"`, { speech: answer, simulatedReply: true });
        });
      });
    });
  };
  const press = (held: number, asked: "button" | "voice") => {
    const what = asked === "voice" ? "Button held" : "Button pressed";
    if (s.power === "off") return add("button", `${what}: nothing happens, the bot is off.`);
    if (!kit.button) return add("button", `${what}: nothing happens, this bot has no button.`);
    if (s.power === "starting") return add("button", `${what}: nothing happens, the bot is still starting.`);
    if (kit.voice && held >= HOLD_MS) return talk(held);
    // The bot acts when the button comes up (loop_button in mod_button.h).
    after(held, () => {
      if (s.alert) return stopAlert("Button pressed: the alert is dismissed.");
      add("button", "Button pressed.", trace({ name: "button" }));
      if (runRules("button")) return;
      if (kit.sound === "buzzer" || (kit.sound && kit.alarmSound)) fx("sound", "It beeps.", "beep");
      gesture();
    });
  };

  const addReminder = (time: string, text: string) => {
    const no = (why: string) => add("reminder", `The reminder can't be added: ${why}.`);
    if (!kit.reminders) return no("this bot doesn't have reminders");
    if (s.power !== "on") return no("the bot isn't running");
    if (!s.online || !s.wifi) return no("the bot's own page needs Wi-Fi");
    if (!text.trim()) return no("it has no text");
    if (s.reminders.length >= MAX_REMINDERS) return no(`the bot holds ${MAX_REMINDERS}`);
    set({ reminders: [...s.reminders, { time, text }] });
    add("reminder", `Reminder added on the bot's page for ${time}: "${text}"`);
    after(1000, check); // one for this very minute goes off at the next look at the clock
  };

  const play = (e: SimEvent) => {
    switch (e.type) {
      case "power-on":
        return powerOn();
      case "power-off":
        return powerOff();
      case "wifi-on":
      case "wifi-off":
        return wifi(e.type === "wifi-on");
      case "button":
        return press(Math.max(0, e.ms ?? PRESS_MS), "button");
      case "voice-hold":
        return press(Math.max(0, e.ms ?? TALK_MS), "voice");
      case "reminder-add":
        return addReminder(e.time ?? clockAt(t, now + MINUTE_MS).time, (e.text ?? "").slice(0, 47));
      case "advance":
        return; // only time passing: it says how far the script runs (scriptEnd in script.ts)
    }
  };

  /** What did not run in the minute that just ended, and why. */
  const reviewMinute = () => {
    const c = clockAt(t, now - MINUTE_MS);
    const why = s.power === "off" ? "the bot was off" : s.power === "starting" ? "the bot was still starting" : !s.clockSet ? "the clock wasn't set" : null;
    if (!why) return;
    for (const r of behavior.rules) {
      const last = fired[r.id];
      if (dueAt(r.when, c.weekday, c.minute) && !inQuietHours(behavior.quietHours, c.minute) && !(last?.day === c.day && last.minute === c.minute)) add("skip", `Rule ${ruleNumbers[r.id]} did not run at ${c.time}: ${why}.`);
    }
    for (const r of s.reminders) if (toMinutes(r.time) === c.minute) add("skip", `The reminder "${r.text}" did not go off at ${c.time}: ${why}. It goes off at ${c.time} tomorrow instead.`);
  };
  const minuteStarts = () => {
    if (s.power !== "on" || !s.clockSet) return;
    const c = clockAt(t, now);
    if (ringing(t, s, now - 1) && s.alert && now - s.alert.since < ALARM_MS && !ringing(t, s, now)) add("sound", "Quiet hours start: the alarm goes silent. The message stays.");
    if (inQuietHours(behavior.quietHours, c.minute))
      for (const r of behavior.rules) if (dueAt(r.when, c.weekday, c.minute)) add("skip", `Rule ${ruleNumbers[r.id]} is skipped: quiet hours.`, { skipped: { ruleId: r.id, weekday: c.weekday, time: c.time } });
    check();
  };

  // ---- The run: at each moment first what was due, then the new minute, then the script ----
  const events = script.map((e, i) => ({ e, ms: e.at * 1000, i })).sort((a, b) => a.ms - b.ms || a.i - b.i);
  let nextMinute = MINUTE_MS;
  for (;;) {
    while (later.length && later[0].power !== power) later.shift();
    const ms = Math.min(later[0]?.ms ?? Infinity, nextMinute, events[0]?.ms ?? Infinity);
    if (ms > opts.until) break;
    now = ms;
    if (later[0]?.ms === ms) later.shift()!.run();
    else if (nextMinute === ms) {
      nextMinute += MINUTE_MS;
      reviewMinute();
      minuteStarts();
    } else play(events.shift()!.e);
  }
  return t;
}

/** The bot at a moment of the simulation. */
export function stateAt(t: Timeline, ms: number): BotState {
  let lo = 0;
  let hi = t.frames.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (t.frames[mid].ms <= ms) lo = mid;
    else hi = mid - 1;
  }
  return t.frames[lo].state;
}

export const ringingAt = (t: Timeline, ms: number): boolean => ringing(t, stateAt(t, ms), ms);

/** How far the head is turned from its middle, `since` ms into a nod: the four servo steps of mod_nod.h. */
export function nodDeg(nod: { min: number; max: number }, since: number): number {
  const steps = [90, nod.min, nod.max, 90];
  return (steps[Math.floor(since / NOD_STEP_MS)] ?? 90) - 90;
}
export function nodDegAt(t: Timeline, ms: number): number {
  const { nodSince } = stateAt(t, ms);
  return t.kit.nod && nodSince !== null ? nodDeg(t.kit.nod, ms - nodSince) : 0;
}

/** wifiNote() in wifi_core.h. With a line from the rules as well, the two take turns (screen_note() in mod_display.h). */
const NO_WIFI = "No Wi-Fi, retrying";

/** What is on the screen: loop_display() in mod_display.h. */
export function viewAt(t: Timeline, ms: number): ScreenView {
  const { kit, behavior } = t;
  const s = stateAt(t, ms);
  if (s.power === "off") return { kind: "off" };
  if (!kit.screen) return { kind: "none" };
  if (s.status && (s.power === "starting" || s.listening)) return { kind: "status", text: s.status.text };
  // A start-up rule's alert waits until the status line from before it, with the bot's address, has had its time.
  const waits = s.alert?.startup && s.status && s.status.until <= s.alert.since + STATUS_MS && ms < s.status.until;
  if (s.alert && !waits) {
    const { rule, pages, face, since } = s.alert;
    const text = pages.length ? pages[Math.floor((ms - since) / PAGE_MS) % pages.length] : kit.button ? "Press the button to stop" : "";
    return { kind: "alert", title: !rule ? "Reminder" : pages.length ? "" : "Alarm", text, face };
  }
  if (s.status && ms < s.status.until) return { kind: "status", text: s.status.text };
  if (ms < s.drawnSmileUntil) return { kind: "smile" };
  const waiting = !s.clockSet && behavior.rules.some((r) => r.when.kind === "at" || r.when.kind === "every");
  return { kind: "home", face: kit.face, happy: ms < s.smileUntil, clock: kit.clock ? (s.clockSet ? clockAt(t, ms).time : "syncing time...") : null, note: waiting && (s.online || Math.floor(ms / 4000) % 3 === 2) ? "time not set" : s.online ? "" : NO_WIFI };
}
