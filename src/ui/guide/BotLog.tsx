"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { canFlash } from "@/flash/flasher";
import { openBotLog, PortBusyError } from "@/flash/serialLog";

const MAX_LINES = 200;
const BUTTON = "See what my bot is saying";
const DISCONNECTED = `The bot disconnected. Plug it back in and press ${BUTTON}.`;

type SerialLike = { getPorts: () => Promise<SerialPort[]>; requestPort: () => Promise<SerialPort> };

/** End-to-end tests set `__poiaraTestSerial` to a fake port, or several (the picker returns the last). Unset in real use. */
function serialApi(): SerialLike | null {
  const fake = (globalThis as { __poiaraTestSerial?: SerialPort | SerialPort[] }).__poiaraTestSerial;
  if (fake) {
    const ports = Array.isArray(fake) ? fake : [fake];
    return { getPorts: async () => ports, requestPort: async () => ports[ports.length - 1] };
  }
  if (typeof navigator === "undefined") return null;
  return (navigator as Navigator & { serial?: SerialLike }).serial ?? null;
}

/**
 * "Your bot says": the bot's USB serial output, live. It reuses the port the browser already allowed during
 * Install (getPorts), and only asks for one (requestPort) when the button is pressed and there's none.
 */
export function BotLog({ autoOpen = false }: { autoOpen?: boolean }) {
  const [supported] = useState(() => !!serialApi() && (canFlash().ok || !!(globalThis as { __poiaraTestSerial?: unknown }).__poiaraTestSerial));
  const [lines, setLines] = useState<string[]>([]);
  const [status, setStatus] = useState<"idle" | "connecting" | "open">("idle");
  const [disconnected, setDisconnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const handle = useRef<{ close(): Promise<void> } | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  const logRef = useRef<HTMLDivElement | null>(null);

  /**
   * `mayAsk` is the button: it may show the browser's port picker, and it explains failures.
   * Without it (auto-open after Install) nothing is shown on failure; it reports whether it connected.
   */
  const connect = useCallback(async (mayAsk: boolean): Promise<boolean> => {
    const api = serialApi();
    if (!api || handle.current || busy.current) return !!handle.current;
    busy.current = true;
    try {
      const ports = await api.getPorts();
      setStatus("connecting");
      setError(null);
      setDisconnected(false);
      // One allowed port: use it. None or several: the button lets the person pick; auto-open only takes a lone one.
      let port: SerialPort | undefined = ports.length === 1 ? ports[0] : undefined;
      if (!port) {
        if (!mayAsk) {
          setStatus("idle");
          return false;
        }
        port = await api.requestPort();
      }
      const h = await openBotLog(
        port,
        (ls) => setLines((prev) => [...prev, ...ls].slice(-MAX_LINES)),
        () => {
          handle.current = null;
          if (!mounted.current) return;
          setStatus("idle");
          setDisconnected(true);
        },
      );
      if (!mounted.current) {
        // The step changed while the port was opening: let it go, or the next open finds it still held.
        await h.close();
        return false;
      }
      handle.current = h;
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
  }, []);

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
      void handle.current?.close();
      handle.current = null;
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
