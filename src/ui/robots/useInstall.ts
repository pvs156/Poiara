"use client";
/**
 * One install, from the press to what the bot says after its restart. The guide's install step, a robot's
 * "Update or reinstall" and "Retry" all run this. It records the robot, the backup and an unfinished install.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { findDevice, recordContact, recordInstall, suffixOf, wrongRobot } from "@/devices/logic";
import { finishInstall, startInstall, type InstallTarget } from "@/devices/recovery";
import { tzText } from "@/devices/timezone";
import { versionAfterRestart, type VersionReport } from "@/devices/usb";
import { installFirmware, wantsDevice, type Board, type InstallResult } from "@/firmware/install";
import { FlashError } from "@/flash/flasher";
import { withPortReleased } from "@/flash/linkSession";
import { useProject } from "@/model/store";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import { useDevices } from "@/stores/devices";
import { emit } from "../ext/events";
import { useDeviceLink } from "../ext/useDeviceLink";
import { IDLE, useInstalling } from "./installing";

export type InstallState = {
  phase: "idle" | "running" | "done" | "error";
  board: Board | null;
  result: InstallResult | null;
  error: FlashError | null;
  /** What the bot said after its restart. "waiting" while it is being asked. */
  report: VersionReport | "waiting" | null;
  /** The design wants voice or speech, and the bot has no key for the site. */
  needsKey: boolean;
};
const START: InstallState = { phase: "idle", board: null, result: null, error: null, report: null, needsKey: false };
export type UseInstall = { state: InstallState; run: (target: InstallTarget) => Promise<void>; /** Asks the bot for its version again; may show the port picker. */ ask: () => Promise<void> };

const store = () => useDevices.getState();

export function useInstall(): UseInstall {
  const { connect } = useDeviceLink();
  const [state, setState] = useState<InstallState>(START);
  const patch = (p: Partial<InstallState>) => setState((s) => ({ ...s, ...p }));
  /** Which run the answers belong to: a newer run, or leaving, makes older answers void. */
  const turn = useRef(0);
  useEffect(() => () => void turn.current++, []);

  const confirm = useCallback(
    async (res: Pick<InstallResult, "mac" | "firmwareVersion">, mayAsk: boolean) => {
      const mine = turn.current;
      patch({ report: "waiting" });
      const report = await versionAfterRestart(() => connect(mayAsk), { mac: res.mac, version: res.firmwareVersion }, mayAsk ? { openAfter: [0] } : {});
      if (turn.current !== mine) return;
      patch({ report });
      if ("version" in report) store().setData((s) => ({ ...s, devices: recordContact(s.devices, { mac: report.mac, at: new Date().toISOString(), fw: report.version, settings: null }) }));
    },
    [connect],
  );

  const run = async (target: InstallTarget) => {
    if (useInstalling.getState().on) return;
    turn.current++;
    useInstalling.setState({ ...IDLE, on: true });
    setState({ ...START, phase: "running" });
    // The design as it is at the press: what is recorded and announced below, whatever is edited or opened meanwhile.
    const { doc, designId, designName, timeZone } = target;
    const pressed = { designId, revision: revisionOf(doc), snapshot: designSnapshot(doc) };
    const unfinished = store().data.pending;
    const record = (mac: string | null) => (mac ? findDevice(store().data.devices, mac) : null);
    try {
      // The installer needs the port to itself: the page's device link lets go of it for the write.
      const res = await withPortReleased(() =>
        installFirmware(doc, (pct) => useInstalling.setState({ pct }), {
          name: designName,
          timeZone,
          version: target.version,
          refuse: (mac) => (target.mac && mac && mac !== target.mac ? wrongRobot(store().data.devices, mac, `${record(target.mac)?.nickname ?? designName} (${suffixOf(target.mac)})`) : null),
          overridesFor: (mac) => record(mac)?.overrides ?? {},
          installedFor: (mac) => record(mac)?.installed?.settings ?? null,
          keepBot: (mac) => target.keep ?? !!record(mac),
          backupFor: (mac) => (unfinished && unfinished.mac === (mac ?? "") ? (unfinished.backup?.settings ?? null) : null),
          onBoard: (board) => patch({ board }),
          onWriting: ({ mac, version, backup }) => {
            const at = new Date().toISOString();
            const keep = target.keep ?? !!record(mac);
            store().setData((s) => startInstall(s, { mac: mac ?? "", version, startedAt: at, designId, designName, snapshot: pressed.snapshot, timeZone, keep, ...(backup && { backup: { settings: backup, at } }) }));
            useInstalling.setState({ writing: true });
          },
        }),
      );
      const { mac, firmwareVersion } = res;
      const at = new Date().toISOString();
      const ownZone = record(mac)?.zone;
      // Built now: this design keeps its parts from here on. By id: another design may be open by the time it ends.
      useProject.getState().markInstalled(designId, at);
      store().setData((s) => ({
        devices: mac ? recordInstall(s.devices, { ...pressed, mac, designName, settings: res.settings, firmwareVersion, at, timeZone, ownAddress: res.ownAddress, own: res.own, backup: res.backup }) : s.devices,
        pending: finishInstall(unfinished, mac),
      }));
      // The zone that went on the robot: its own, when it kept one.
      emit("install:succeeded", { ...pressed, at, firmwareVersion, mac, timeZone: tzText(res.settings.tz, res.own.tz ? ownZone : timeZone) });
      patch({ phase: "done", result: res, needsKey: res.device === "none" && wantsDevice(doc) });
      void confirm(res, false);
    } catch (e) {
      patch({ phase: "error", error: e instanceof FlashError ? e : new FlashError(String(e), "Unplug the bot, plug it back in, and try again.") });
    } finally {
      useInstalling.setState(IDLE);
    }
  };

  const ask = async () => {
    if (state.result) await confirm(state.result, true);
  };
  return { state, run, ask };
}
