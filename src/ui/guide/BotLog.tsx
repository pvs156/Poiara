"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { canFlash } from "@/flash/flasher";
import { openBotLog, PortBusyError } from "@/flash/serialLog";

const MAX_LINES = 200;
const BUTTON = "See what my bot is saying";
const DISCONNECTED = `The bot disconnected. Plug it back in and press ${BUTTON}.`;

type SerialLike = { getPorts: () => Promise<SerialPort[]>; requestPort: () => Promise<SerialPort> };

/** End-to-end tests set `__poiaraTestSerial` to a fake port (no USB in a test browser). Unset in real use. */
function serialApi(): SerialLike | null {
  const fake = (globalThis as { __poiaraTestSerial?: SerialPort }).__poiaraTestSerial;
  if (fake) return { getPorts: async () => [fake], requestPort: async () => fake };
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
  const logRef = useRef<HTMLDivElement | null>(null);

  const connect = useCallback(async (mayAsk: boolean) => {
    const api = serialApi();
    if (!api || handle.current || busy.current) return;
    busy.current = true;
    try {
      let port = (await api.getPorts())[0];
      setStatus("connecting");
      setError(null);
      setDisconnected(false);
      if (!port) {
        if (!mayAsk) return setStatus("idle");
        port = await api.requestPort();
      }
      handle.current = await openBotLog(
        port,
        (ls) => setLines((prev) => [...prev, ...ls].slice(-MAX_LINES)),
        () => {
          handle.current = null;
          setStatus("idle");
          setDisconnected(true);
        },
      );
      setShown(true);
      setStatus("open");
    } catch (e) {
      setStatus("idle");
      if (e instanceof PortBusyError) setError(e.message);
      else if (e instanceof Error && e.name === "NotFoundError") return; // the picker was closed without a port
      else setError(`Couldn't open the bot's USB port (${e instanceof Error ? e.message : String(e)}). Unplug the bot, plug it back in, and try again.`);
    } finally {
      busy.current = false;
    }
  }, []);

  // After Install the board resets; give its USB port a moment to come back before opening it.
  useEffect(() => {
    if (!autoOpen || !supported) return;
    const t = setTimeout(() => void connect(false), 500);
    return () => clearTimeout(t);
  }, [autoOpen, supported, connect]);

  useEffect(
    () => () => {
      void handle.current?.close();
      handle.current = null;
    },
    [],
  );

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
