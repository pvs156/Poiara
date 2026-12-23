"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { answerCheck, checksFor, forgetCheck, orphanFails, recordFindings, stateOf, type BuildCheck, type CheckResult, type CheckState } from "@/commission/checks";
import { judge, linkProblem, parseRun, type DeviceCheckId, type Findings } from "@/commission/device";
import { deviceForDesign } from "@/devices/query";
import { loadFirmware } from "@/firmware/useFirmware";
import type { DeviceLink } from "@/flash/deviceLink";
import { PortBusyError } from "@/flash/serialLog";
import { softwareFingerprint, staleSteps } from "@/guide/progress";
import { buildGuide, type GuideStep } from "@/guide/steps";
import { useProject } from "@/model/store";
import { useDevices } from "@/stores/devices";
import { useDeviceLink } from "../ext/useDeviceLink";
import { BotLog } from "./BotLog";
import { patchDesign } from "./designPatch";

const WORD: Record<CheckState, string> = { pass: "Pass", fail: "Fail", recheck: "Needs recheck", unchecked: "Not checked" };
/** How long the bot is asked whether its button was pressed, and how often. */
const PRESS_WAIT_MS = 20_000;
const PRESS_POLL_MS = 500;
/** How long the bot's version waits for this app's own. It comes with the whole firmware, which can be slow to load. */
const VERSION_WAIT_MS = 15_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function State({ state }: { state: CheckState }) {
  return (
    <span className="gd-state" data-state={state}>
      {WORD[state]}
    </span>
  );
}

function Fixes({ lines }: { lines: string[] }) {
  return (
    <ul className="fixes">
      {lines.map((n) => (
        <li key={n}>{n}</li>
      ))}
    </ul>
  );
}

const recheckText = (r: CheckResult) => `${r.detail ?? "Something this depends on changed."}${r.was === "fail" ? " It failed before." : r.was === "pass" ? " It passed before." : ""}`;

function PersonCheck({ check, result }: { check: BuildCheck; result: CheckResult }) {
  const answer = (a: "yes" | "no") => {
    const { project, set } = useProject.getState();
    set(answerCheck(project, check, a, new Date().toISOString()));
  };
  return (
    <div className="test" data-check={check.id}>
      <p>{check.label}</p>
      <div className="yn">
        <button className={result.state === "pass" ? "chip on" : "chip"} aria-pressed={result.state === "pass"} onClick={() => answer("yes")}>
          Yes
        </button>
        <button className={result.state === "fail" ? "chip bad" : "chip"} aria-pressed={result.state === "fail"} onClick={() => answer("no")}>
          No
        </button>
        <State state={result.state} />
      </div>
      {result.state === "unchecked" && check.test?.later && <p className="gd-why">It happens at its own time, so you can answer this one later.</p>}
      {result.state === "recheck" && <p className="gd-why">{recheckText(result)} Look again and answer.</p>}
      {result.state === "fail" && <Fixes lines={check.fixes} />}
    </div>
  );
}

/** The Test step: what a person sees, hears and feels, then what the bot can answer itself over USB, then its log. */
export function Checks({ steps }: { steps: GuideStep[] }) {
  const project = useProject((s) => s.project);
  const checks = useMemo(() => checksFor(project, steps), [project, steps]);
  const results = useMemo(() => new Map(checks.map((c) => [c.id, stateOf(project, c)])), [project, checks]);
  const gone = useMemo(() => orphanFails(project, checks), [project, checks]);
  const people = checks.filter((c) => c.source === "person");
  const device = checks.filter((c) => c.source === "device");
  const stateIs = (c: BuildCheck, ...states: CheckState[]) => states.includes(results.get(c.id)!.state);
  const works = people.length > 0 && people.every((c) => stateIs(c, "pass") || (c.test?.later && stateIs(c, "unchecked"))) && !device.some((c) => stateIs(c, "fail", "recheck"));

  return (
    <div className="tests">
      {people.map((c) => (
        <PersonCheck key={c.id} check={c} result={results.get(c.id)!} />
      ))}
      {gone.map((c) => (
        <div key={c.id} className="test" data-check={c.id}>
          <p>
            {c.label} <State state="recheck" />
          </p>
          <p className="gd-why">This failed before, and the design no longer has it.</p>
          <button className="msg-btn" onClick={() => useProject.getState().set(forgetCheck(useProject.getState().project, c.id))}>
            Remove it from the list
          </button>
        </div>
      ))}
      {works && <p className="ok celebrate">Everything you checked works. Enjoy it on your desk!</p>}
      <DeviceChecks checks={device} results={results} hub={project.parts.some((l) => l.partId === "power-hub")} />
      <BotLog />
    </div>
  );
}

function DeviceChecks({ checks, results, hub }: { checks: BuildCheck[]; results: Map<string, CheckResult>; hub: boolean }) {
  const { supported, connect } = useDeviceLink();
  const [phase, setPhase] = useState<"idle" | "asking" | "press">("idle");
  const [seen, setSeen] = useState<Findings>({});
  const [problem, setProblem] = useState<string | null>(null);
  /** Counts runs: a run that is no longer the current one (skipped, or the step was left) stops by itself. */
  const run = useRef(0);
  /** The same for the wait for a press, which can be skipped on its own. */
  const pressRun = useRef(0);
  useEffect(
    () => () => {
      run.current++;
    },
    [],
  );

  /** "Press the button now": asks the bot for its count until it goes up. */
  const waitForPress = useCallback(async (link: DeviceLink, from: number, live: () => boolean): Promise<Findings["device.button"] | null> => {
    let base = from;
    const until = Date.now() + PRESS_WAIT_MS;
    while (Date.now() < until) {
      await sleep(PRESS_POLL_MS);
      if (!live()) return null;
      const reply = await link.request("check.run");
      if (!live()) return null;
      if (!reply.ok) return { status: "unchecked", seen: linkProblem(reply.code) };
      const n = parseRun(reply.data)?.buttonPresses;
      if (n === undefined) continue;
      if (n > base) return { status: "pass", seen: "The bot counted your press." };
      base = n; // lower: it restarted meanwhile and counts from nothing
    }
    return { status: "recheck", seen: "No press reached the bot. If you did press it, check the button's two wires, then run the checks again." };
  }, []);

  const ask = async (pick: boolean) => {
    const mine = ++run.current;
    const live = () => run.current === mine;
    // The design being checked, whichever is open by the time the bot has answered.
    const designId = useProject.getState().openId;
    const record = (f: Findings) => {
      const at = new Date().toISOString();
      setSeen((before) => ({ ...before, ...f }));
      patchDesign(designId, (doc) => recordFindings(doc, f, at), at);
    };
    setPhase("asking");
    setProblem(null);
    setSeen({});
    try {
      const link = await connect(true, pick);
      if (!live() || !link) return;
      const hello = await link.hello();
      if (!live()) return;
      if (!hello.ok) return setProblem(linkProblem(hello.code));
      const reply = await link.request("check.run");
      if (!live()) return;
      const facts = reply.ok ? parseRun(reply.data) : null;
      const design = useProject.getState().designs.find((d) => d.id === designId)?.doc;
      const robot = deviceForDesign(useDevices.getState().data.devices, designId);
      const said = {
        hello: hello.data,
        run: facts,
        knownMac: robot?.mac ?? null,
        // By the guide's own tick, and by what this browser last put on the bot: a step can be ticked without installing.
        settingsOld: !!design && (staleSteps(design, buildGuide(design)).has("flash") || (!!robot?.installed && softwareFingerprint(robot.installed.snapshot) !== softwareFingerprint(design))),
      };
      // What the bot said counts at once; only its version waits, for this app's own to load.
      const findings = judge({ ...said, installVersion: undefined });
      record(findings);
      if (findings["device.board"]?.status !== "fail") {
        const compare = (installVersion: string | null) => {
          if (live()) record({ "device.firmware": judge({ ...said, installVersion })["device.firmware"] });
        };
        const late = setTimeout(() => compare(null), VERSION_WAIT_MS);
        void loadFirmware()
          .catch(() => null)
          .then((f) => {
            clearTimeout(late);
            compare(f?.manifest.version ?? null);
          });
      }
      if (!reply.ok && reply.code !== "unknown-command") return setProblem(linkProblem(reply.code));
      const presses = facts?.buttonPresses;
      if (presses === undefined || findings["device.board"]?.status === "fail" || !checks.some((c) => c.id === "device.button")) return;
      setPhase("press");
      const wait = ++pressRun.current;
      const press = await waitForPress(link, presses, () => live() && pressRun.current === wait);
      if (press) record({ "device.button": press });
    } catch (e) {
      if (!live()) return;
      if (e instanceof PortBusyError) setProblem(e.message);
      else if (!(e instanceof Error && e.name === "NotFoundError")) setProblem("Couldn't open the bot's USB port. Unplug the bot, plug it back in, and try again.");
    } finally {
      if (live()) setPhase("idle");
    }
  };

  const skipPress = () => {
    pressRun.current++;
    setPhase("idle");
  };

  return (
    <section className="gd-device" aria-labelledby="gd-device-title">
      <h2 id="gd-device-title">What the bot can check itself</h2>
      {supported ? (
        <>
          <p className="small">
            {hub ? "Unplug the power adapter first, then plug the board into this computer with the USB-C cable. Never use both at once." : "Plug the board into this computer with the USB-C cable."}
          </p>
          <div className="row">
            <button className="secondary" disabled={phase !== "idle"} onClick={() => void ask(false)}>
              {phase === "idle" ? "Run checks" : phase === "press" ? "Waiting for the button…" : "Asking the bot…"}
            </button>
            {phase === "idle" && (
              <button className="ghost" onClick={() => void ask(true)}>
                Choose another USB port
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="small">These need Chrome or Edge on a computer, with the bot plugged in.</p>
      )}
      {phase === "press" && (
        <div className="gd-press" role="status">
          <strong>Press the button on your bot now</strong>, once and briefly.{" "}
          <button className="msg-btn" onClick={skipPress}>
            Skip
          </button>
        </div>
      )}
      {problem && (
        <p className="gd-problem" role="status">
          {problem}
        </p>
      )}
      <ul className="gd-list">
        {checks.map((c) => {
          const r = results.get(c.id)!;
          const now = seen[c.id as DeviceCheckId];
          return (
            <li key={c.id} data-check={c.id}>
              <span className="gd-label">{c.label}</span>
              <State state={r.state} />
              {now?.seen && (
                <p className="gd-why">
                  {now.seen}
                  {now.status === "unchecked" && (r.state === "pass" || r.state === "fail") && " The result from before still stands."}
                </p>
              )}
              {!now?.seen && r.state === "recheck" && <p className="gd-why">{recheckText(r)}{!r.detail && " Run the checks again."}</p>}
              {r.state === "fail" && <Fixes lines={c.fixes} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
