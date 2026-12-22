"use client";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import type { DeviceLink } from "@/flash/deviceLink";
import { connectLink, currentLink, linkSupported, releaseLink, subscribeLink } from "@/flash/linkSession";

/** The components that asked for the link and still show it. The port is let go when the last one leaves. */
const holders = new Set<symbol>();

export type UseDeviceLink = {
  /** Whether this browser can open the bot's USB port at all. */
  supported: boolean;
  /** The page's open link, or null. It changes when the link opens, is released, or the bot goes away. */
  link: DeviceLink | null;
  /**
   * The open link, connecting first if there is none. `mayAsk` (a button press) may show the browser's port picker.
   * `pick` (with `mayAsk`) always shows it, to choose another robot: the picked one becomes the page's link, for
   * every component that uses it. Null when there is no port to use without asking, or the component has gone.
   * Throws what opening throws, and a picker closed without a choice.
   */
  connect: (mayAsk: boolean, pick?: boolean) => Promise<DeviceLink | null>;
  /** Stops holding the link. The port is let go once no component holds it. */
  release: () => Promise<void>;
};

/**
 * The page's one device link (src/flash/linkSession.ts), for React. Several components can use it at once: the
 * bot's log, the guide's device checks, a robot card. Each holds the link from its `connect` until it unmounts or
 * calls `release`.
 */
export function useDeviceLink(): UseDeviceLink {
  const link = useSyncExternalStore(subscribeLink, currentLink, () => null);
  const me = useRef<symbol | null>(null);
  const mounted = useRef(true);

  const letGo = useCallback(async () => {
    const mine = me.current;
    if (!mine || !holders.delete(mine)) return;
    if (holders.size === 0) await releaseLink();
  }, []);

  const connect = useCallback(async (mayAsk: boolean, pick = false) => {
    me.current ??= Symbol("link holder");
    const mine = me.current;
    const opened = await connectLink({ mayAsk, pick });
    if (!opened) return null;
    if (!mounted.current) {
      // The component left while the port was opening: let it go, or the next open finds it still held.
      if (holders.size === 0) await releaseLink();
      return null;
    }
    holders.add(mine);
    return opened;
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      void letGo();
    };
  }, [letGo]);

  return { supported: linkSupported(), link, connect, release: letGo };
}
