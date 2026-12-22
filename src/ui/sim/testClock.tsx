"use client";
/**
 * Giving a bot its own time back after a comparison, also when the Simulate tab is left in the middle of one. The tab's
 * hold on the USB port ends the moment it goes, before anything can still be sent, so this one, mounted for as long as
 * the page is open, holds the port with it and lets go last.
 */
import { useEffect } from "react";
import type { DeviceLink } from "@/flash/deviceLink";
import { useDeviceLink } from "../ext/useDeviceLink";

type Hold = { connect: () => Promise<unknown>; release: () => Promise<void> };
let keeper: Hold | null = null;
/** Counts the comparisons: one that ends must not let go of the port for the one that has begun since. */
let turn = 0;

/** Renders nothing. Stream G's mount. */
export function TestClockKeeper() {
  const { connect, release } = useDeviceLink();
  useEffect(() => {
    const me: Hold = { connect: () => connect(false), release };
    keeper = me;
    return () => {
      if (keeper === me) keeper = null;
    };
  }, [connect, release]);
  return null;
}

/** A comparison begins on the link that is open. Gives back what ends it: the bot goes back to the real time. */
export async function holdTestClock(link: DeviceLink): Promise<() => Promise<void>> {
  const mine = ++turn;
  await keeper?.connect().catch(() => null);
  let ended = false;
  return async () => {
    if (ended) return;
    ended = true;
    // Always sent: an earlier visit may have left the clock on. Firmware without one just says so.
    if (link.canWrite) await link.request("sim.time", { off: true });
    if (mine === turn) await keeper?.release();
  };
}
