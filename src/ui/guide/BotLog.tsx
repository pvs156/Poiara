"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { canFlash } from "@/flash/flasher";
import type { DeviceLink } from "@/flash/deviceLink";
import { PortBusyError } from "@/flash/serialLog";
import { useDeviceLink } from "../ext/useDeviceLink";

const MAX_LINES = 200;
const BUTTON = "See what my bot is saying";
const DISCONNECTED = `The bot disconnected. Plug it back in and press ${BUTTON}.`;

/**
 * "Your bot says": the bot's USB serial output, live, over the page's device link (src/ui/ext/useDeviceLink.ts).
 * It reuses the port the browser already allowed during Install, and only asks for one when the button is pressed
 * and there's none. Replies and events of the link's own protocol are not log lines.
 */
export function BotLog({ autoOpen = false }: { autoOpen?: boolean }) {
  const { supported, link: sessionLink, connect: openLink } = useDeviceLink();
  const [lines, setLines] = useState<string[]>([]);
  const [status, setStatus] = useState<"idle" | "connecting" | "open">("idle");
  const [disconnected, setDisconnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  /** The link this log is reading, and how to stop listening to it. */
  const reading = useRef<{ link: DeviceLink; stop: () => void } | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  const logRef = useRef<HTMLDivElement | null>(null);

  /**
   * `mayAsk` is the button: it may show the browser's port picker, and it explains failures.
   * Without it (auto-open after Install) nothing is shown on failure; it reports whether it connected.
   */
  const connect = useCallback(
    async (mayAsk: boolean): Promise<boolean> => {
      if (!supported || reading.current || busy.current) return !!reading.current;
      busy.current = true;
      try {
        setStatus("connecting");
        setError(null);
        setDisconnected(false);
        const link = await openLink(mayAsk);
        if (!mounted.current) return false;
        if (!link) {
          // No port to use without asking; the button lets the person pick.
          setStatus("idle");
          return false;
        }
        const offLog = link.onLog((ls) => setLines((prev) => [...prev, ...ls].slice(-MAX_LINES)));
        const offClose = link.onClose(() => {
          reading.current = null;
          if (!mounted.current) return;
          setStatus("idle");
          setDisconnected(true);
        });
        reading.current = { link, stop: () => (offLog(), offClose()) };
        setShown(true);
        setStatus("open");
        return true;
      } catch (e) {
        if (!mounted.current) return false;
        setStatus("idle");
        if (!mayAsk) return false; // e.g. the board is still restarting after Install; the button is there
        if (e instanceof PortBusyError) setError(e.message);
        else if (e instanceof Error && e.name === "NotFoundError") return false; // the picker was closed without a port
        else setError(`Couldn't open the bot's USB port (${e instanceof Error ? e.message : String(e)}). Unplug the bot, plug it back in, and try again.`);
        return false;
      } finally {
        busy.current = false;
      }
    },
    [supported, openLink],
  );

  // Something else let the port go (an install needs it to itself): this log is no longer reading.
  useEffect(() => {
    const r = reading.current;
    if (!r || sessionLink === r.link) return;
    r.stop();
    reading.current = null;
    setStatus("idle");
  }, [sessionLink]);

  // After Install the board resets and its USB port can take a moment to come back: try a few times, quietly.
  useEffect(() => {
    if (!autoOpen || !supported) return;
    const delays = [500, 1500, 3000];
    let t: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const attempt = (i: number) => {
      t = setTimeout(async () => {
        if (stopped) return;
        const ok = await connect(false);
        if (!ok && !stopped && i + 1 < delays.length) attempt(i + 1);
      }, delays[i] - (i ? delays[i - 1] : 0));
    };
    attempt(0);
    return () => {
      stopped = true;
      clearTimeout(t);
    };
  }, [autoOpen, supported, connect]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // The link itself is let go by useDeviceLink once no component holds it.
      reading.current?.stop();
      reading.current = null;
    };
  }, []);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines, disconnected]);

  if (!supported) return <p className="issue">{canFlash().reason}</p>;

  return (
    <div className="bot-log">
      <button className="secondary" onClick={() => void connect(true)} disabled={status !== "idle"}>
        {BUTTON}
      </button>
      {error && (
        <p className="issue" role="alert">
          {error}
        </p>
      )}
      {shown && (
        <>
          <h2>Your bot says</h2>
          <div className="log-lines" role="log" aria-label="Your bot says" aria-live="polite" ref={logRef}>
            {lines.map((l, i) => (
              <div key={i}>{l || " "}</div>
            ))}
            {disconnected && <div className="log-note">{DISCONNECTED}</div>}
          </div>
          <div className="log-actions">
            <button className="secondary" onClick={() => void navigator.clipboard?.writeText(lines.join("\n")).catch(() => {})}>
              Copy
            </button>
            <button className="secondary" onClick={() => setLines([])}>
              Clear
            </button>
          </div>
        </>
      )}
    </div>
  );
}
