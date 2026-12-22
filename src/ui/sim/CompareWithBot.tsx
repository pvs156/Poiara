"use client";
/**
 * "Compare with my bot": what a real bot does, against this script's simulation. Live over USB, or from a pasted log.
 * It reads and compares. It never changes the design, the guide or the design's status.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { DeviceLink } from "@/flash/deviceLink";
import { PortBusyError } from "@/flash/serialLog";
import { compareTrace, eventRows, eventsOf, follow, notChecked, parseTrace, quietTimes, sawRules, toTraceEvent, WATCH_MS, type Comparison, type EventRow, type Following, type Session, type Step } from "@/sim/trace";
import type { Timeline, TraceEvent } from "@/sim/types";
import { useDeviceLink } from "../ext/useDeviceLink";
import { holdTestClock } from "./testClock";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const times = (n: number) => `${n} time${n === 1 ? "" : "s"}`;

/** `rules`: whether the bot's rules themselves were compared with the design's (sawRules). `has`: whether the design has any.
 * `quiet`: how many of the times when quiet hours hold a rule back were watched. Null for a log, which can't show it. */
function Result({ r, rules, has, quiet, total, moved }: { r: Comparison; rules: boolean; has: boolean; quiet: Following["quiet"] | null; /** How many such times the script has. */ total: number; moved?: boolean }) {
  if (r.kind === "empty") return <p>There are no behavior lines in this log. They start with &quot;@evt&quot;, and firmware from before the Behavior tab doesn&apos;t send them.</p>;
  if (r.kind === "waiting")
    return (
      <p>
        {r.matched} of {r.total} events match so far.{quiet && total > 0 && ` Quiet hours: ${quiet.checked} of ${times(total)} checked.`}
      </p>
    );
  if (r.kind === "match") {
    const all = !total || quiet?.checked === total;
    return (
      <>
        <p>
          {all && rules ? (
            <>
              <span className="ok">✓ Your bot matches the simulation:</span> all {r.total} events, in the same order.{total > 0 && ` Quiet hours held its rules back at the ${times(total)} the script has.`}
            </>
          ) : (
            <strong>All {r.total} events match the simulation, in the same order.</strong>
          )}
        </p>
        {!all && (
          <p>
            {quiet
              ? `Quiet hours were checked at ${quiet.checked} of ${times(total)}, so this doesn't show that your bot keeps them.`
              : `Quiet hours hold a rule back ${total === 1 ? "once" : times(total)} in this script. That was not checked: a log can't show whether your bot was on then.`}
          </p>
        )}
        {!rules && (
          <p>
            {r.sawStart ? "Your bot's firmware doesn't say which rules it has" : "Your bot says which rules it has when it starts, and its start was not seen"}, so this doesn&apos;t show that they are this design&apos;s rules. Its smiles, nods, chimes
            and later messages may be different. {r.sawStart ? "Install the design again, then compare." : "Compare from the bot's start to check that."}
          </p>
        )}
        <p className="small">
          {rules && has && "Your bot has this design's rules and quiet hours. It doesn't report its smiles, nods, chimes and later messages, so look and listen for those. "}
          {rules && !r.sawStart && "The bot's start was not seen, so its start was not compared. "}
          {moved && "The bot's clock was moved, so only the times above were played, not the hours between them. "}A match doesn&apos;t change this design&apos;s status.
        </p>
      </>
    );
  }
  return (
    <>
      <p>
        <strong>First difference, after {r.matched === 1 ? "1 event that matches" : `${r.matched} events that match`}:</strong>
      </p>
      <p className="issue">{r.message}</p>
    </>
  );
}

const STATUS: Record<EventRow["status"], string> = { match: "Matches", differs: "Different", waiting: "Still to come", skipped: "Not compared" };
/** Each event of the simulation and what the bot did for it. */
function Rows({ rows }: { rows: EventRow[] }) {
  if (!rows.length) return null;
  return (
    <ol className="pr-events" aria-label="Event by event">
      {rows.map((r, i) => (
        <li key={i} data-status={r.status}>
          <span className="pr-status">{STATUS[r.status]}</span>
          <span>
            {r.text}
            {r.when && ` (${r.when}${r.time ? ` in the simulation, time ${r.time}` : ""})`}
            {r.why && <small>{r.why}</small>}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** How often the bot is told that this page is still there. Without a word for five minutes it drops the test clock (mod_behavior.h). */
const KEEP_MS = 30_000;
const NEW: Session = { events: [], done: [], missed: [] };

function Live({ t }: { t: Timeline }) {
  const { link: open, connect, release } = useDeviceLink();
  /** How far this comparison has got. It outlives the connection only while the bot restarts. */
  const [session, setSession] = useState<Session>(NEW);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testClock, setTestClock] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  /** The step whose minute is being watched. */
  const [watching, setWatching] = useState<string | null>(null);
  const [reminder, setReminder] = useState(false);
  /** The short code of the rules the bot has: undefined until it says, or when it can't. */
  const [rules, setRules] = useState<string | null | undefined>(undefined);
  const reading = useRef<{ link: DeviceLink; stop: () => void; giveBack: () => Promise<void> } | null>(null);
  const mounted = useRef(true);
  const restarting = useRef(false);

  const now = follow(t, { ...session, rules });
  const { step } = now;
  useEffect(() => {
    restarting.current = step?.start !== undefined;
  });

  const startOver = useCallback(() => {
    setSession(NEW);
    setMoved(false);
    setWatching(null);
  }, []);
  const end = useCallback(
    (message: string | null) => {
      reading.current?.stop();
      void reading.current?.giveBack();
      reading.current = null;
      if (!mounted.current) return;
      setConnected(false);
      setTestClock(null);
      setWatching(null);
      setRules(undefined);
      setError(message);
    },
    [],
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      reading.current?.stop();
      void reading.current?.giveBack();
      reading.current = null;
    };
  }, []);
  // Something else took the port, such as an install.
  useEffect(() => {
    if (!reading.current || open === reading.current.link) return;
    end("The bot's USB port was needed for something else. Connect again to go on.");
    startOver();
  }, [open, end, startOver]);

  // Ten seconds of silence around the minute, from a bot that still answers.
  useEffect(() => {
    if (!watching) return;
    const timer = setTimeout(() => {
      void (async () => {
        const r = await reading.current?.link.request("ping");
        if (!mounted.current || !reading.current) return;
        setWatching(null);
        if (r?.ok || r?.code === "no-write") setSession((s) => ({ ...s, done: [...s.done, watching] }));
        else setError("The bot didn't answer, so this was not counted. Check the cable, then try again.");
      })();
    }, WATCH_MS);
    return () => clearTimeout(timer);
  }, [watching]);

  // The bot's test clock ends by itself once this page is gone. Firmware from before that answers with an error.
  useEffect(() => {
    if (!testClock) return;
    const timer = setInterval(() => {
      void reading.current?.link.request<{ test?: boolean }>("sim.time", { keep: true }).then((r) => {
        if (!mounted.current || !reading.current || !r.ok || r.data.test !== false) return;
        setTestClock(null);
        setWatching(null);
        setError("The bot heard nothing from this page for a while and went back to its own time. Start over to compare.");
      });
    }, KEEP_MS);
    return () => clearInterval(timer);
  }, [testClock]);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const link = await connect(true);
      if (!link || !mounted.current) return;
      const offEvent = link.onEvent(({ name, data }) => {
        const e = toTraceEvent(name, data);
        if (!e) return;
        // The bot's test clock ends when it restarts.
        if (e.name === "boot") {
          setTestClock(null);
          setWatching(null);
        }
        setSession((s) => ({ ...s, events: [...s.events, e] }));
      });
      const offClose = link.onClose(() => {
        // On some boards a restart takes the USB port along.
        const keep = restarting.current;
        end(keep ? "The bot disconnected. Connect again to go on where you were." : "The bot disconnected. Plug it back in and connect again.");
        if (!keep) startOver();
      });
      const giveBack = holdTestClock(link);
      reading.current = { link, stop: () => (offEvent(), offClose()), giveBack: async () => (await giveBack)() };
      setConnected(true);
      // Asked for, so that it is known before anything is played, and when the bot's start is left out.
      void link.request<{ rules?: number; hash?: string }>("beh.rules").then((r) => {
        if (mounted.current && reading.current?.link === link && r.ok) setRules(r.data?.hash ?? (r.data?.rules === 0 ? null : undefined));
      });
    } catch (e) {
      if (!mounted.current || (e instanceof Error && e.name === "NotFoundError")) return; // the picker was closed
      setError(e instanceof PortBusyError ? e.message : "Couldn't open the bot's USB port. Unplug the bot, plug it back in, and try again.");
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const setClock = async ({ id, clock, confirm }: Step) => {
    const link = reading.current?.link;
    if (!link || !clock) return;
    setBusy(true);
    setError(null);
    const r = await link.request("sim.time", clock);
    if (!mounted.current) return;
    setBusy(false);
    if (r.ok) {
      setTestClock(`${DAYS[clock.d]} ${clock.t}`);
      setMoved(true);
      if (confirm === "quiet") setWatching(id);
    } else if (r.code === "unknown-command") setError("The firmware on your bot doesn't have a test clock yet. Install the design again, then compare.");
    else setError(`The bot didn't take the test clock: ${r.message || r.code}`);
  };
  const stop = async () => {
    setBusy(true);
    // The bot goes back to the real time.
    await reading.current?.giveBack();
    end(null);
    await release();
    if (!mounted.current) return;
    startOver();
    setBusy(false);
  };
  const done = (s: Step) => {
    if (s.reminder) setReminder(true);
    setSession((x) => ({ ...x, done: [...x.done, s.id] }));
  };
  const leftBehind = reminder && <p className="beh-warning">Delete the reminder you added on the bot&apos;s page when you are done, or it goes off on a real day too.</p>;

  if (!connected)
    return (
      <>
        <button className="secondary" disabled={busy} onClick={() => void start()}>
          Connect my bot
        </button>
        <p className="small">If a message is showing on the bot, dismiss it first. Reminders saved on the bot go off during the comparison too, and count as a difference.</p>
        {error && (
          <p className="issue" role="alert">
            {error}
          </p>
        )}
        {leftBehind}
      </>
    );

  const canMove = open?.canWrite !== false;
  const isWatched = !!step && watching === step.id;
  return (
    <>
      <div className="sim-result" role="status">
        <Result r={now.result} rules={sawRules(t, session.events, rules)} has={t.rulesHash !== null} quiet={now.quiet} total={now.quiet.total} moved={moved} />
        <Rows rows={eventRows(t, session.events, { live: true, missed: session.missed, rules })} />
      </div>
      {step && (
        <div className="sim-next">
          <strong>Next on your bot</strong>
          <ol>
            {step.clock && (
              <li>
                {canMove ? (
                  <button className="msg-btn sim-btn" disabled={busy || isWatched} onClick={() => void setClock(step)}>
                    Set the bot&apos;s test clock to {DAYS[step.clock.d]} {step.clock.t}
                  </button>
                ) : (
                  <>This USB port can only be read, so the bot&apos;s clock can&apos;t be moved. Wait until {`${DAYS[step.clock.d]} ${step.clock.t}`}.</>
                )}
              </li>
            )}
            <li>
              {step.text}
              {isWatched && <strong> Watching for {WATCH_MS / 1000} seconds…</strong>}
            </li>
          </ol>
          <div className="row">
            {step.confirm === "done" && (
              <button className="msg-btn sim-btn" onClick={() => done(step)}>
                Done, go on
              </button>
            )}
            {step.confirm === "quiet" && (!step.clock || !canMove) && !isWatched && (
              <button className="msg-btn sim-btn" onClick={() => setWatching(step.id)}>
                Watch for {WATCH_MS / 1000} seconds
              </button>
            )}
            {step.confirm === "quiet" && (
              <button
                className="linkish"
                onClick={() => {
                  setWatching(null);
                  setSession((s) => ({ ...s, noQuiet: true }));
                }}
              >
                Leave out the quiet-hour checks
              </button>
            )}
            {step.start !== undefined && (
              <button className="linkish" onClick={() => setSession((s) => ({ ...s, missed: [...s.missed, step.start!] }))}>
                Leave out the start
              </button>
            )}
          </div>
          {step.start !== undefined && <p className="small">Nothing happens when you press it? Leave out the start: the rest can still be compared.</p>}
        </div>
      )}
      {testClock && <p className="small">The bot runs on its test clock, set to {testClock}. Its screen says TEST CLOCK. Stop comparing to give it its own time back.</p>}
      {error && (
        <p className="issue" role="alert">
          {error}
        </p>
      )}
      {leftBehind}
      <div className="row">
        <button className="msg-btn sim-btn" onClick={() => (setError(null), startOver())}>
          Start over
        </button>
        <button className="msg-btn sim-btn" disabled={busy} onClick={() => void stop()}>
          Stop comparing
        </button>
      </div>
    </>
  );
}

/** `what`: what is compared, in words. */
export function CompareWithBot({ timeline, what = "this script" }: { timeline: Timeline; what?: string }) {
  const { supported } = useDeviceLink();
  const [log, setLog] = useState("");
  const [pasted, setPasted] = useState<TraceEvent[] | null>(null);
  const total = eventsOf(timeline).length;
  return (
    <section className="sim-compare">
      <h2>Compare with my bot</h2>
      <p className="small">
        Run {what} on a bot you built, and see where it does something else. {what === "this script" ? "The script" : "It"} makes {total} event{total === 1 ? "" : "s"}.
      </p>
      <p className="small">Not checked, here or in the simulation. Look and listen for these on your bot:</p>
      <ul className="pr-unchecked" aria-label="Not checked">
        {notChecked(timeline.kit).map((x) => (
          <li key={x}>
            {x} <span className="sim-label">Not checked</span>
          </li>
        ))}
      </ul>
      {supported ? <Live t={timeline} /> : <p className="small">This browser can&apos;t read the bot over USB. Use Chrome or Edge on a computer, or paste a log here.</p>}
      <details className="row-details">
        <summary>Paste a log instead</summary>
        <textarea
          className="sim-paste"
          aria-label="Your bot's log"
          rows={5}
          spellCheck={false}
          placeholder='@evt boot {"rules":1}'
          value={log}
          onChange={(e) => {
            setLog(e.target.value);
            setPasted(null);
          }}
        />
        <button className="secondary" disabled={!log.trim()} onClick={() => setPasted(parseTrace(log))}>
          Compare the log
        </button>
        {pasted && (
          <div className="sim-result" role="status">
            <Result r={compareTrace(timeline, pasted)} rules={sawRules(timeline, pasted)} has={timeline.rulesHash !== null} quiet={null} total={quietTimes(timeline).length} />
            <Rows rows={eventRows(timeline, pasted)} />
          </div>
        )}
      </details>
    </section>
  );
}
