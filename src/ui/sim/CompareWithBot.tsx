"use client";
/**
 * "Compare with my bot": what a real bot does, against this script's simulation. Live over USB, or from a pasted log.
 * It reads and compares. It never changes the design, the guide or the design's status.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { DeviceLink } from "@/flash/deviceLink";
import { PortBusyError } from "@/flash/serialLog";
import { compareTrace, eventsOf, nextStep, parseTrace, toTraceEvent, type Comparison } from "@/sim/trace";
import type { Timeline, TraceEvent } from "@/sim/types";
import { useDeviceLink } from "../ext/useDeviceLink";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function Result({ r }: { r: Comparison }) {
  if (r.kind === "empty") return <p>There are no behavior lines in this log. They start with &quot;@evt&quot;, and firmware from before the Behavior tab doesn&apos;t send them.</p>;
  if (r.kind === "waiting")
    return (
      <p>
        {r.matched} of {r.total} events match so far.
      </p>
    );
  if (r.kind === "match")
    return (
      <>
        <p>
          <span className="ok">✓ Your bot matches the simulation:</span> all {r.total} events, in the same order.
        </p>
        <p className="small">
          {!r.sawStart && "The log began after the bot started, so its start was not compared. "}A match doesn&apos;t change this design&apos;s status.
        </p>
      </>
    );
  return (
    <>
      <p>
        <strong>First difference, after {r.matched === 1 ? "1 event that matches" : `${r.matched} events that match`}:</strong>
      </p>
      <p className="issue">{r.message}</p>
    </>
  );
}

function Live({ t }: { t: Timeline }) {
  const { link: open, connect, release } = useDeviceLink();
  const [events, setEvents] = useState<TraceEvent[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testClock, setTestClock] = useState<string | null>(null);
  const reading = useRef<{ link: DeviceLink; stop: () => void } | null>(null);
  const mounted = useRef(true);

  const end = useCallback((message: string | null) => {
    reading.current?.stop();
    reading.current = null;
    if (!mounted.current) return;
    setEvents(null);
    setTestClock(null);
    setError(message);
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      reading.current?.stop();
      reading.current = null;
    };
  }, []);
  // Something else took the port, such as an install.
  useEffect(() => {
    if (reading.current && open !== reading.current.link) end("The bot's USB port was needed for something else. Connect again to go on.");
  }, [open, end]);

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
        if (e.name === "boot") setTestClock(null);
        setEvents((all) => [...(all ?? []), e]);
      });
      const offClose = link.onClose(() => end("The bot disconnected. Plug it back in and connect again."));
      reading.current = { link, stop: () => (offEvent(), offClose()) };
      setEvents([]);
    } catch (e) {
      if (!mounted.current || (e instanceof Error && e.name === "NotFoundError")) return; // the picker was closed
      setError(e instanceof PortBusyError ? e.message : "Couldn't open the bot's USB port. Unplug the bot, plug it back in, and try again.");
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const setClock = async (c: { d: number; t: string }) => {
    const link = reading.current?.link;
    if (!link) return;
    setBusy(true);
    setError(null);
    const r = await link.request("sim.time", c);
    if (!mounted.current) return;
    setBusy(false);
    if (r.ok) setTestClock(`${DAYS[c.d]} ${c.t}`);
    else if (r.code === "unknown-command") setError("The firmware on your bot doesn't have a test clock yet. Install the design again, then compare.");
    else setError(`The bot didn't take the test clock: ${r.message || r.code}`);
  };
  const stop = async () => {
    const link = reading.current?.link;
    // The bot goes back to the real time.
    if (link?.canWrite && testClock) await link.request("sim.time", { off: true });
    end(null);
    await release();
  };

  if (!events)
    return (
      <>
        <button className="secondary" disabled={busy} onClick={() => void start()}>
          Connect my bot
        </button>
        {error && (
          <p className="issue" role="alert">
            {error}
          </p>
        )}
      </>
    );

  const result = compareTrace(t, events, { live: true });
  const next = result.kind === "waiting" ? nextStep(t, result.matched, result.sawStart) : null;
  return (
    <>
      <div className="sim-result" role="status">
        <Result r={result} />
      </div>
      {next && (
        <div className="sim-next">
          <strong>Next on your bot</strong>
          <ol>
            {next.clock && (
              <li>
                {open?.canWrite === false ? (
                  <>This USB port can only be read, so the bot&apos;s clock can&apos;t be moved. Wait until {`${DAYS[next.clock.d]} ${next.clock.t}`}.</>
                ) : (
                  <button className="msg-btn" disabled={busy} onClick={() => void setClock(next.clock!)}>
                    Set the bot&apos;s test clock to {DAYS[next.clock.d]} {next.clock.t}
                  </button>
                )}
              </li>
            )}
            {next.todo.map((s) => (
              <li key={s}>{s}</li>
            ))}
            {!next.todo.length && <li>Wait a few seconds. The next event comes by itself.</li>}
          </ol>
        </div>
      )}
      {testClock && <p className="small">The bot runs on its test clock, set to {testClock}. Its screen says TEST CLOCK. Unplugging the bot ends it.</p>}
      {error && (
        <p className="issue" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button className="msg-btn" onClick={() => setEvents([])}>
          Start over
        </button>
        <button className="msg-btn" onClick={() => void stop()}>
          Stop comparing
        </button>
      </div>
    </>
  );
}

export function CompareWithBot({ timeline }: { timeline: Timeline }) {
  const { supported } = useDeviceLink();
  const [log, setLog] = useState("");
  const [pasted, setPasted] = useState<TraceEvent[] | null>(null);
  const total = eventsOf(timeline).length;
  return (
    <section className="sim-compare">
      <h2>Compare with my bot</h2>
      <p className="small">
        Run this script on a bot you built, and see where it does something else. The script makes {total} event{total === 1 ? "" : "s"}.
      </p>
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
            <Result r={compareTrace(timeline, pasted)} />
          </div>
        )}
      </details>
    </section>
  );
}
