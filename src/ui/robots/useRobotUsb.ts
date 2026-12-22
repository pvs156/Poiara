"use client";
/** Everything "My robots" does over USB: find out who is plugged in, read it, and change it. Records what came back. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { DeviceLink } from "@/flash/deviceLink";
import { PortBusyError } from "@/flash/serialLog";
import type { Editable } from "@/devices/fields";
import { addRobot, findDevice, recordApplied, recordContact, suffixOf, wrongRobot } from "@/devices/logic";
import type { DeviceRecord } from "@/devices/types";
import { checkRobot, inspectRobot, sendSettings } from "@/devices/usb";
import { useDevices } from "@/stores/devices";
import { useDeviceLink } from "../ext/useDeviceLink";

/** Where a message belongs: a robot's card (its MAC), or the "add a robot" button. */
export const ADD = "add";
export type Notice = { on: string; ok: boolean; text: string; /** The plugged-in robot is not in the list and can be added. */ canAdd?: boolean };
/** What a robot said before an update. Not answering is an answer too: it can still be installed. */
export type Look = { answered: true; fw: string; chip: string; settingsFormat: number } | { answered: false; why: string };
export type RobotUsb = {
  supported: boolean;
  /** The robot that answered on the link that is open right now, or null. */
  liveMac: string | null;
  /** What is going on and for which card, or null. One thing at a time: there is one link. */
  busy: { on: string; text: string } | null;
  notice: Notice | null;
  /** Reads the plugged-in robot if it is this one. `pick` opens the browser's port picker first. */
  check: (r: DeviceRecord, pick?: boolean) => Promise<void>;
  /** Asks this robot what it runs. Null when another robot answered, or no port was opened: the card says which. */
  inspect: (r: DeviceRecord) => Promise<Look | null>;
  /** Sends these settings to this robot. True when the robot confirmed them. */
  apply: (r: DeviceRecord, values: Partial<Editable>, zone?: string) => Promise<boolean>;
  /** Adds a robot: the one on the open link, or with `pick` one chosen in the browser's port picker. */
  add: (on: string, pick: boolean) => Promise<void>;
};

const label = (r: DeviceRecord) => `${r.nickname} (${suffixOf(r.mac)})`;
const records = () => useDevices.getState().data.devices;
const save = (fn: (list: DeviceRecord[]) => DeviceRecord[]) => useDevices.getState().setData((s) => ({ ...s, devices: fn(s.devices) }));

export function useRobotUsb(): RobotUsb {
  const { supported, link, connect } = useDeviceLink();
  const [live, setLive] = useState<{ link: DeviceLink; mac: string } | null>(null);
  const [busy, setBusy] = useState<RobotUsb["busy"]>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  /** Opens the link and runs `fn` on it, one at a time, with the port's own problems in plain words. */
  const over = useCallback(
    async (on: string, text: string, pick: boolean, fn: (link: DeviceLink) => Promise<Notice | null>): Promise<Notice | null> => {
      if (running.current) return null;
      running.current = true;
      setBusy({ on, text });
      setNotice(null);
      let result: Notice | null = null;
      try {
        const open = await connect(true, pick);
        if (open) result = await fn(open);
      } catch (e) {
        // NotFoundError: the picker was closed without a choice. Nothing happened, so nothing to say.
        if (e instanceof PortBusyError) result = { on, ok: false, text: e.message };
        else if ((e as { name?: string } | null)?.name !== "NotFoundError") result = { on, ok: false, text: `Couldn't open the robot's USB port (${e instanceof Error ? e.message : String(e)}). Unplug it, plug it back in, and try again.` };
      } finally {
        running.current = false;
        if (mounted.current) {
          setBusy(null);
          setNotice(result);
        }
      }
      return result;
    },
    [connect],
  );

  /** Refuses the robot that answered in place of `r`, and says which one it is. */
  const notThisOne = (r: DeviceRecord, mac: string): Notice => {
    const known = !!findDevice(records(), mac);
    return { on: r.mac, ok: false, ...(!known && { canAdd: true }), text: `${wrongRobot(records(), mac, label(r))} Nothing was changed.${known ? "" : " It isn't in My robots yet."}` };
  };

  const check = async (r: DeviceRecord, pick = false) => {
    await over(r.mac, "Looking for the robot…", pick, async (open) => {
      const c = await checkRobot(open, r.mac);
      if (c.kind === "failed") return { on: r.mac, ok: false, text: c.message };
      setLive({ link: open, mac: c.mac });
      if (c.kind === "other") return notThisOne(r, c.mac);
      save((list) => recordContact(list, { mac: c.mac, at: new Date().toISOString(), fw: c.fw, settings: c.settings }));
      return c.note ? { on: r.mac, ok: false, text: c.note } : { on: r.mac, ok: true, text: "Read just now." };
    });
  };

  const inspect = async (r: DeviceRecord) => {
    let look: Look | null = null;
    // The open link is another robot's: only the port picker can reach this one.
    const pick = !!live && live.link === link && live.mac !== r.mac;
    await over(r.mac, "Looking for the robot…", pick, async (open) => {
      const i = await inspectRobot(open, r.mac);
      if (i.kind === "failed") {
        look = { answered: false, why: i.message };
        return null;
      }
      setLive({ link: open, mac: i.mac });
      if (i.kind === "other") return notThisOne(r, i.mac);
      save((list) => recordContact(list, { mac: i.mac, at: new Date().toISOString(), fw: i.fw, settings: null }));
      look = { answered: true, fw: i.fw, chip: i.chip, settingsFormat: i.settingsFormat };
      return null;
    });
    return look;
  };

  const apply = async (r: DeviceRecord, values: Partial<Editable>, zone?: string) => {
    const done = await over(r.mac, "Sending to the robot…", false, async (open) => {
      const s = await sendSettings(open, r.mac, values);
      if (s.kind === "failed") return { on: r.mac, ok: false, text: s.message };
      setLive({ link: open, mac: s.mac });
      if (s.kind === "other") return notThisOne(r, s.mac);
      save((list) => recordApplied(list, r.mac, s.values, new Date().toISOString(), zone));
      return { on: r.mac, ok: true, text: "Applied. The robot confirmed the new settings." };
    });
    return !!done?.ok;
  };

  const add = async (on: string, pick: boolean) => {
    await over(on, "Looking for the robot…", pick, async (open) => {
      const c = await checkRobot(open, null);
      if (c.kind === "failed") return { on, ok: false, text: c.message };
      const known = findDevice(records(), c.mac);
      setLive({ link: open, mac: c.mac });
      if (c.kind === "ok") save((list) => addRobot(list, { mac: c.mac, at: new Date().toISOString(), fw: c.fw, settings: c.settings }));
      const now = findDevice(records(), c.mac);
      const text = `${now ? label(now) : suffixOf(c.mac)} ${known ? "is already in My robots. Read just now." : "was added."}`;
      return { on, ok: c.kind === "ok" && !c.note, text: c.kind === "ok" && c.note ? `${text} ${c.note}` : text };
    });
  };

  return { supported, liveMac: live && link === live.link ? live.mac : null, busy, notice, check, inspect, apply, add };
}
