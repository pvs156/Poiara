"use client";
/**
 * One install, from the press to what the bot says after its restart. The guide's install step, a robot's
 * "Update or reinstall" and "Retry" all run this. It records the robot, the backup and an unfinished install, and it
 * goes on when the screen that started it is closed (installing.ts keeps how it went).
 */
import { useEffect, useMemo } from "react";
import { findDevice, otherDesign, recordContact, recordInstall, suffixOf, wrongRobot } from "@/devices/logic";
import { finishInstall, startInstall, type InstallTarget } from "@/devices/recovery";
import { tzText } from "@/devices/timezone";
import { versionAfterRestart } from "@/devices/usb";
import { installFirmware, wantsDevice, type InstallResult } from "@/firmware/install";
import type { DeviceLink } from "@/flash/deviceLink";
import { FlashError } from "@/flash/flasher";
import { withPortReleased } from "@/flash/linkSession";
import { useProject } from "@/model/store";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import { useDevices } from "@/stores/devices";
import { currentId } from "@/stores/history";
import { emit } from "../ext/events";
import { useDeviceLink } from "../ext/useDeviceLink";
import { IDLE, START, patchRun, useInstalling, type InstallState, type RunKey } from "./installing";

export type UseInstall = { state: InstallState; run: (target: InstallTarget) => Promise<void>; /** Asks the bot for its version again; may show the port picker. */ ask: () => Promise<void> };

const store = () => useDevices.getState();
const UNREAD =
  "The settings on the bot couldn't be read. Unplug the bot, plug it back in or use another USB cable, then try again. If they still can't be read, the next try installs anyway: that replaces the bot's key and what was changed on the bot, such as its name.";

/** A mounted component that can open the page's link. `passing`: it lets go again once the bot has answered. */
type Opener = { connect: (mayAsk: boolean) => Promise<DeviceLink | null>; release: () => Promise<void>; passing: boolean };
/** The newest screen last. The first is the one that is always there (InstallMount). */
const openers: Opener[] = [];
function useOpener(passing: boolean): Opener {
  const { connect, release } = useDeviceLink();
  const me = useMemo(() => ({ connect: (mayAsk: boolean) => connect(mayAsk), release, passing }), [connect, release, passing]);
  useEffect(() => {
    if (me.passing) openers.unshift(me);
    else openers.push(me);
    return () => void openers.splice(openers.indexOf(me), 1);
  }, [me]);
  return me;
}
/** Lets an install ask the bot for its version when the screen it was started from is gone. */
export const usePassingLink = () => void useOpener(true);

/** Which run the answers belong to: a newer one makes older answers void. */
let turn = 0;

async function confirm(res: Pick<InstallResult, "mac" | "firmwareVersion">, pressed?: Opener) {
  const mine = turn;
  const current = () => turn === mine && !!useInstalling.getState().run;
  const used = new Set<Opener>();
  const open = async () => {
    const via = pressed ?? openers.at(-1);
    if (!via || !current()) return null;
    used.add(via);
    return via.connect(!!pressed);
  };
  patchRun({ report: "waiting" });
  const report = await versionAfterRestart(open, { mac: res.mac, version: res.firmwareVersion }, pressed ? { openAfter: [0] } : {});
  for (const o of used) if (o.passing) await o.release();
  if (!current()) return;
  patchRun({ report });
  if ("version" in report) store().setData((s) => ({ ...s, devices: recordContact(s.devices, { mac: report.mac, at: new Date().toISOString(), fw: report.version, settings: null }) }));
}

async function install(key: RunKey, target: InstallTarget) {
  if (useInstalling.getState().on) return;
  turn++;
  const last = useInstalling.getState().run;
  /** The robot this place was just told about: its settings can't be read. */
  const told = last?.key === key ? last.unread : null;
  // The design as it is at the press: what is recorded and announced below, whatever is edited or opened meanwhile.
  const { doc, designId, designName, timeZone } = target;
  useInstalling.setState({ ...IDLE, on: true, run: { ...START, key, name: designName, phase: "running", seen: false } });
  const end = (p: Partial<InstallState>) => useInstalling.setState((s) => ({ ...IDLE, run: s.run && { ...s.run, ...p } }));
  const pressed = { revision: revisionOf(doc), snapshot: designSnapshot(doc) };
  /** The design's id: the account may give it a new one while this runs. */
  const idNow = () => currentId(designId);
  const unfinished = store().data.pending;
  const record = (mac: string | null) => (mac ? findDevice(store().data.devices, mac) : null);
  try {
    // The installer needs the port to itself: the page's device link lets go of it for the write.
    const res = await withPortReleased(() =>
      installFirmware(doc, (pct) => useInstalling.setState({ pct }), {
        name: designName,
        timeZone,
        version: target.version,
        refuse: (mac) => {
          if (!mac || mac === target.mac) return null;
          if (target.mac) return wrongRobot(store().data.devices, mac, `${record(target.mac)?.nickname ?? designName} (${suffixOf(target.mac)})`);
          // Whichever is plugged in, but not one that has another design: that takes a yes, which names the robot.
          const known = record(mac);
          if (!known?.designId || known.designId === idNow()) return null;
          patchRun({ otherMac: mac });
          return otherDesign(known, designName);
        },
        unread: (mac) => {
          if (told === (mac ?? "")) return null;
          patchRun({ unread: mac ?? "" });
          return UNREAD;
        },
        overridesFor: (mac) => record(mac)?.overrides ?? {},
        installedFor: (mac) => record(mac)?.installed?.settings ?? null,
        keepBot: (mac) => target.keep ?? !!record(mac),
        backupFor: (mac) => (unfinished && unfinished.mac === (mac ?? "") ? (unfinished.backup?.settings ?? null) : null),
        onBoard: (board) => patchRun({ board }),
        onWriting: ({ mac, version, backup }) => {
          const at = new Date().toISOString();
          const keep = target.keep ?? !!record(mac);
          store().setData((s) => startInstall(s, { mac: mac ?? "", version, startedAt: at, designId: idNow(), designName, snapshot: pressed.snapshot, timeZone, keep, ...(backup && { backup: { settings: backup, at } }) }));
          useInstalling.setState({ writing: true });
        },
      }),
    );
    const { mac, firmwareVersion } = res;
    const at = new Date().toISOString();
    const ownZone = record(mac)?.zone;
    // Built now: this design keeps its parts from here on. By id: another design may be open by the time it ends.
    useProject.getState().markInstalled(idNow(), at);
    store().setData((s) => ({
      devices: mac ? recordInstall(s.devices, { ...pressed, designId: idNow(), mac, designName, settings: res.settings, firmwareVersion, at, timeZone, ownAddress: res.ownAddress, own: res.own, backup: res.backup }) : s.devices,
      pending: finishInstall(unfinished, mac),
    }));
    // The zone that went on the robot: its own, when it kept one.
    emit("install:succeeded", { ...pressed, designId: idNow(), at, firmwareVersion, mac, timeZone: tzText(res.settings.tz, res.own.tz ? ownZone : timeZone) });
    end({ phase: "done", result: res, needsKey: res.device === "none" && wantsDevice(doc) });
    void confirm(res);
  } catch (e) {
    end({ phase: "error", error: e instanceof FlashError ? e : new FlashError(String(e), "Unplug the bot, plug it back in, and try again.") });
  }
}

/** The installs started from one place. Its state is there again when that place is closed and opened. */
export function useInstall(key: RunKey): UseInstall {
  const me = useOpener(false);
  const run = useInstalling((s) => (s.run?.key === key ? s.run : null));
  const ask = async () => {
    const res = useInstalling.getState().run?.result;
    if (res) await confirm(res, me);
  };
  return { state: run ?? START, run: (target) => install(key, target), ask };
}
