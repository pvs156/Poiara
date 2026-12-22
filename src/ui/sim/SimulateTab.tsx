"use client";
/**
 * The Simulate tab: this design's behavior on a virtual clock. The only thing it writes is the script (`doc.sim`), which
 * changes neither the design's revision nor its status.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { settingsFor } from "@/firmware/settings";
import { useProject } from "@/model/store";
import { MAX_SIM_EVENTS, type SimEvent } from "@/model/v1/sim";
import type { TabId } from "@/model/v1/tabs";
import { clockAt, ringingAt, simulate, stateAt } from "@/sim/engine";
import { LABEL } from "@/sim/expectedLog";
import { FRESH, headAt, isMoving, MAX_RUN_MS, moveTo, nextAt, sayingAt, screenAt, tick, visibleEntries, type Run } from "@/sim/player";
import { describeEvent, eventEnd, insertEvent, scriptEnd, scriptOf, simulateScript, startOf, whyNotEvent, withAdvance } from "@/sim/script";
import type { SimStart, Timeline } from "@/sim/types";
import { useDerived } from "../derive";
import { useModel } from "../state";
import { Viewer } from "../Viewer";
import { BotScreen } from "./BotScreen";
import { CompareWithBot } from "./CompareWithBot";
import { canPlaySounds, openSounds, type Sounds } from "./sounds";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const PRESSES = [
  { ms: 100, label: "short" },
  { ms: 1000, label: "1 second" },
  { ms: 3000, label: "3 seconds" },
];
const TICK_MS = 50;
const HOUR_MS = 3600_000;

/** Drawn again only when the head moves: the 3D view is the slow part of a tick. */
const Head = memo(function Head({ deg }: { deg: number }) {
  const { project, style, placements } = useDerived();
  const p = project.shell.params;
  const pieces = useModel((s) => s.pieces);
  const failed = useModel((s) => s.status === "error");
  if (!pieces) return <div className="sim-head sim-wait">{failed ? "The 3D model couldn't be built. The Bot tab says why." : "Building the 3D model…"}</div>;
  return (
    <div className="sim-head">
      <Viewer pieces={pieces} placements={placements} color={p.color} pivotZ={style.pivotZ(p)} size={{ width: p.width, depth: p.depth, height: p.height, top: style.topZ(p) }} showParts="none" nodDeg={deg} camera="iso" />
    </div>
  );
});

/** The log keeps this many lines on the page: enough for days of rules. */
const MAX_LINES = 300;
const Log = memo(function Log({ t, count }: { t: Timeline; count: number }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const from = Math.max(0, count - MAX_LINES);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [count, t]);
  return (
    <div className="log-lines sim-log" role="log" aria-label="What happens" tabIndex={0} ref={ref}>
      {from > 0 && <div className="log-note">{from} earlier lines are not shown.</div>}
      {t.entries.slice(from, count).map((e, i) => (
        <div key={from + i}>
          <span className="sim-stamp">{clockAt(t, e.ms).stamp}</span>
          {e.text}
        </div>
      ))}
    </div>
  );
});

export function SimulateTab({ onGo }: { onGo: (t: TabId) => void }) {
  const openId = useProject((s) => s.openId);
  const empty = useProject((s) => !s.project.parts.length);
  if (empty)
    return (
      <section>
        <h1>Simulate</h1>
        <p className="lede">This bot has no parts yet. Once it has a screen, a sound or a button, you can try its behavior here.</p>
        <button className="secondary" onClick={() => onGo("bot")}>
          Go to the Bot tab
        </button>
      </section>
    );
  return <Simulation key={openId} onGo={onGo} />;
}

function Simulation({ onGo }: { onGo: (t: TabId) => void }) {
  const doc = useProject((s) => s.project);
  const script = scriptOf(doc.sim);
  const start = startOf(doc.sim);
  const timeline = useMemo(
    () => simulate(settingsFor(doc, { timeZone: "UTC" }), doc.behavior, scriptOf(doc.sim), { start: startOf(doc.sim), until: MAX_RUN_MS }),
    [doc],
  );
  const own = useMemo(() => simulateScript(doc), [doc]);

  // ---- The run ----
  const [run, setRun] = useState<Run>(FRESH);
  const live = useRef({ run: FRESH, timeline, sounds: null as Sounds | null });
  useEffect(() => {
    live.current.timeline = timeline;
  }, [timeline]);
  const show = useCallback((next: { run: Run; passed: { fx?: Parameters<Sounds["play"]>[0] }[] }) => {
    const l = live.current;
    l.run = next.run;
    setRun(next.run);
    // After a jump only the last sound: a day of them at once is noise.
    const heard = next.passed.flatMap((e) => (e.fx && e.fx !== "nod" && e.fx !== "smile" ? [e.fx] : [])).at(-1);
    if (heard) l.sounds?.play(heard);
    l.sounds?.alarm(next.run.playing && ringingAt(l.timeline, next.run.pos));
  }, []);
  const moving = isMoving(run);
  useEffect(() => {
    if (!moving) return;
    const id = setInterval(() => show(tick(live.current.timeline, live.current.run, performance.now())), TICK_MS);
    return () => clearInterval(id);
  }, [moving, show]);
  useEffect(() => {
    const l = live.current;
    return () => l.sounds?.close();
  }, []);

  // ---- The script ----
  const save = (next: SimEvent[], at: SimStart = start) => useProject.getState().set({ sim: { start: at, script: next } });
  /** Time that ran on past the end of the script becomes part of it. */
  const keep = (pos: number) => {
    const next = withAdvance(script, start, pos);
    if (next !== script) save(next);
  };
  const go = (to: number) => {
    const next = moveTo(timeline, live.current.run, to, performance.now());
    show(next);
    keep(next.run.pos);
  };
  const toggle = () => {
    const now = tick(timeline, live.current.run, performance.now());
    show({ ...now, run: { ...now.run, playing: !run.playing && now.run.pos < MAX_RUN_MS } });
    if (run.playing) keep(now.run.pos);
  };
  const reset = () => show({ run: { ...FRESH, speed: run.speed }, passed: [] });
  const insert = (e: Omit<SimEvent, "at">) => {
    const event: SimEvent = { at: Math.ceil(live.current.run.pos / 1000), ...e };
    const grown = withAdvance(script, start, event.at * 1000);
    const next = insertEvent(grown, event);
    if (next === grown) return;
    save(next);
    // The new timeline, before React has drawn it: what this event does shows at once.
    const t = simulate(settingsFor(doc, { timeZone: "UTC" }), doc.behavior, next, { start, until: MAX_RUN_MS });
    live.current.timeline = t;
    const now = { ...live.current.run, seen: event.at * 1000 - 1 };
    show(moveTo(t, now, run.playing ? event.at * 1000 : eventEnd(event, start), performance.now()));
  };

  // ---- What it looks like now ----
  const { pos } = run;
  const kit = timeline.kit;
  const state = stateAt(timeline, pos);
  const clock = clockAt(timeline, pos);
  const next = nextAt(timeline, pos);
  const saying = sayingAt(run);
  const full = script.length >= MAX_SIM_EVENTS;
  const atEnd = pos >= MAX_RUN_MS;
  const left = (doc.behavior?.rules ?? []).flatMap((r) => (r.on && !timeline.behavior.rules.some((x) => x.id === r.id) ? [timeline.ruleNumbers[r.id]] : []));

  const [goTo, setGoTo] = useState("12:00");
  const [press, setPress] = useState(PRESSES[0].ms);
  const [reminder, setReminder] = useState({ time: "10:00", text: "Call home" });
  const [sound, setSound] = useState(false);
  const canHear = canPlaySounds();

  const why = (type: SimEvent["type"]) => (full ? "The script is full." : atEnd ? "The simulation has ended." : whyNotEvent(type, kit, state));
  const events = { on: why("power-on"), off: why("power-off"), press: why("button"), talk: why("voice-hold"), wifiOn: why("wifi-on"), wifiOff: why("wifi-off"), add: why("reminder-add") };
  const reasons = [
    ["Switch on", events.on],
    ["Switch off", events.off],
    ["Press the button", events.press],
    ["Hold and talk", events.talk],
    ["Turn Wi-Fi on", events.wifiOn],
    ["Turn Wi-Fi off", events.wifiOff],
    ["Add a reminder", events.add],
  ].filter((r): r is [string, string] => !!r[1]);

  return (
    <section className="sim">
      <h1>Simulate</h1>
      <p className="lede">Watch a day of your bot&apos;s behavior in a minute: its rules, quiet hours, reminders and button.</p>
      <p className="sim-labels">
        <strong className="sim-label">{LABEL.simulation}</strong>
      </p>
      {left.length > 0 && (
        <p className="beh-warning" role="note">
          {left.length === 1 ? `Rule ${left[0]} can't run on this bot, so it` : `Rules ${left.join(", ")} can't run on this bot, so they`} do{left.length === 1 ? "es" : ""} nothing here, or on the bot.{" "}
          <button className="linkish" onClick={() => onGo("behavior")}>
            Open Behavior
          </button>
        </p>
      )}
      {!doc.behavior?.rules.length && (
        <p className="beh-warning" role="note">
          This bot has no rules yet. You can still try what it does without them.{" "}
          <button className="linkish" onClick={() => onGo("behavior")}>
            Open Behavior
          </button>
        </p>
      )}

      <div className={kit.nod ? "sim-stage sim-two" : "sim-stage"}>
        {kit.screen ? (
          <BotScreen view={screenAt(timeline, run)} kind={kit.screen} time={{ ms: run.playing && run.speed === 1 ? pos : run.real, blinkS: kit.blink }} />
        ) : (
          <p className="sim-noscreen">This bot has no screen.</p>
        )}
        {kit.nod && <Head deg={headAt(timeline, run)} />}
      </div>
      <div className="row sim-press">
        <button className="msg-btn sim-btn" disabled={!!events.press} onClick={() => insert({ type: "button", ms: press })}>
          Press the button
        </button>
        <select className="beh-select" aria-label="Press length" value={press} disabled={!!events.press} onChange={(e) => setPress(Number(e.target.value))}>
          {PRESSES.map((p) => (
            <option key={p.ms} value={p.ms}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      {saying && (
        <p className="sim-caption" role="status">
          Would say: &quot;{saying}&quot; <span className="sim-label">{LABEL.reply}</span>
        </p>
      )}
      <div className="sim-transport">
        <p className="sim-clock">
          <strong data-testid="sim-clock">{clock.stamp}</strong>
          <span className="small">{state.power === "off" ? "The bot is off" : state.power === "starting" ? "The bot is starting" : state.clockSet || !kit.clock ? "Virtual time" : "The bot doesn't know the time yet"}</span>
        </p>
        <div className="row">
          <button className="primary" disabled={atEnd} onClick={toggle}>
            {run.playing ? "Pause" : "Play"}
          </button>
          <button className="secondary" onClick={reset}>
            Reset
          </button>
          <span className="sim-speed" role="group" aria-label="Speed">
            {([1, 60] as const).map((x) => (
              <button key={x} className={run.speed === x ? "chip sim-btn on" : "chip sim-btn"} aria-pressed={run.speed === x} onClick={() => show({ run: { ...live.current.run, speed: x }, passed: [] })}>
                {x}×
              </button>
            ))}
          </span>
        </div>
        <div className="row sim-jumps">
          <button className="msg-btn sim-btn" disabled={atEnd} onClick={() => go(live.current.run.pos + 60_000)}>
            +1 min
          </button>
          <button className="msg-btn sim-btn" disabled={atEnd} onClick={() => go(live.current.run.pos + HOUR_MS)}>
            +1 h
          </button>
          <button className="msg-btn sim-btn" disabled={next === null} onClick={() => next !== null && go(next)}>
            Skip to next event
          </button>
          <span className="sim-field">
            <input className="beh-time" type="time" aria-label="Go to time" value={goTo} onChange={(e) => setGoTo(e.target.value)} />
            <button className="msg-btn sim-btn" disabled={!goTo || atEnd} onClick={() => go(eventEnd({ at: Math.floor(live.current.run.pos / 1000), type: "advance", time: goTo }, start))}>
              Go
            </button>
          </span>
        </div>
        {atEnd && <p className="small">A simulation runs for 14 days at most. Press Reset to start again.</p>}
      </div>

      <h2>Do something else to the bot</h2>
      <div className="sim-events">
        <div className="row">
          <button className="msg-btn sim-btn" disabled={!!events.talk} onClick={() => insert({ type: "voice-hold" })}>
            Hold and talk
          </button>
          <span className="sim-label">{LABEL.reply}</span>
        </div>
        <div className="row">
          <button className="msg-btn sim-btn" disabled={!!events.wifiOff} onClick={() => insert({ type: "wifi-off" })}>
            Turn Wi-Fi off
          </button>
          <button className="msg-btn sim-btn" disabled={!!events.wifiOn} onClick={() => insert({ type: "wifi-on" })}>
            Turn Wi-Fi on
          </button>
          <button className="msg-btn sim-btn" disabled={!!events.off} onClick={() => insert({ type: "power-off" })}>
            Switch off
          </button>
          <button className="msg-btn sim-btn" disabled={!!events.on} onClick={() => insert({ type: "power-on" })}>
            Switch on
          </button>
        </div>
        <div className="row">
          <input className="beh-time" type="time" aria-label="Reminder time" value={reminder.time} disabled={!kit.reminders} onChange={(e) => setReminder({ ...reminder, time: e.target.value })} />
          <input className="beh-text" type="text" aria-label="Reminder text" maxLength={47} value={reminder.text} disabled={!kit.reminders} onChange={(e) => setReminder({ ...reminder, text: e.target.value })} />
          <button className="msg-btn sim-btn" aria-label="Add" disabled={!!events.add || !reminder.time || !reminder.text.trim()} onClick={() => insert({ type: "reminder-add", time: reminder.time, text: reminder.text.trim() })}>
            Add a reminder
          </button>
        </div>
        {kit.reminders && <p className="small">Only in the simulation. On a real bot you add reminders on its own page.</p>}
      </div>
      {full ? (
        <p className="small">{MAX_SIM_EVENTS} events is the most a script holds. Remove one to add another.</p>
      ) : (
        reasons.length > 0 && (
          <details className="beh-cannot">
            <summary>Why are some choices off?</summary>
            <ul>
              {reasons.map(([name, reason]) => (
                <li key={name}>
                  {name}: {reason}
                </li>
              ))}
            </ul>
          </details>
        )
      )}

      <div className="sim-hardware">
        <label className="beh-switch">
          <input
            type="checkbox"
            aria-label="Sound"
            checked={sound}
            disabled={!canHear}
            onChange={(e) => {
              setSound(e.target.checked);
              live.current.sounds?.close();
              live.current.sounds = e.target.checked ? openSounds() : null;
              live.current.sounds?.alarm(run.playing && ringingAt(timeline, pos));
            }}
          />
          Sound
        </label>
        <span className="small">
          {!canHear ? "This browser can't play the sounds. " : !kit.sound ? "This bot has nothing to make a sound with. " : ""}
          {!kit.nod && (kit.screen ? "This bot doesn't nod: it smiles instead." : "This bot doesn't nod.")}
        </span>
        <span className="sim-label">Motion and sound: {LABEL.hardware}</span>
      </div>

      <h2>What happens</h2>
      <Log t={timeline} count={visibleEntries(timeline, pos).length} />

      <h2>The script</h2>
      <p className="small">
        Saved with the design, and added to the build pack with the log it should give. It ends at {clockAt(timeline, scriptEnd(script, start)).stamp}.
      </p>
      <div className="row sim-field">
        <span>Starts on</span>
        <select
          className="beh-select"
          aria-label="Start day"
          value={start.day}
          onChange={(e) => {
            save(script, { ...start, day: Number(e.target.value) });
            reset();
          }}
        >
          {DAY_NAMES.map((d, i) => (
            <option key={d} value={i}>
              {d}
            </option>
          ))}
        </select>
        <span>at</span>
        <input
          className="beh-time"
          type="time"
          aria-label="Start time"
          value={start.time}
          onChange={(e) => {
            if (!e.target.value) return;
            save(script, { ...start, time: e.target.value });
            reset();
          }}
        />
      </div>
      <ol className="sim-script">
        {script.map((e, i) => (
          <li key={i}>
            <span className="sim-stamp">{clockAt(timeline, e.at * 1000).stamp}</span>
            <span className="sim-what">{describeEvent(e)}</span>
            <button
              className="ghost"
              aria-label={`Remove event ${i + 1}: ${describeEvent(e)}`}
              disabled={script.length === 1}
              onClick={() => {
                save(script.filter((_, k) => k !== i));
                reset();
              }}
            >
              Remove
            </button>
          </li>
        ))}
      </ol>
      <button
        className="msg-btn sim-btn"
        disabled={!doc.sim}
        onClick={() => {
          useProject.getState().set({ sim: undefined });
          reset();
        }}
      >
        Clear the script
      </button>

      <CompareWithBot timeline={own} />
    </section>
  );
}
