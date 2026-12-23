/**
 * Is this tab older than the site? A release replaces the site's files, so a part of the page that wasn't loaded yet
 * is gone: the 3D builder and the USB installer then can't start, and trying again doesn't help. A reload does.
 */
import { create } from "zustand";

/** Set for each build in next.config.ts. */
export const RELEASE = process.env.POIARA_RELEASE ?? "dev";

/** What to say when something couldn't load because of that. */
export const UPDATED = "Poiara was updated while this page was open. Reload the page to go on.";

/** `newer`: the site has another release. `hidden`: the person has put the offer off. */
export const useRelease = create<{ newer: boolean; hidden: boolean }>()(() => ({ newer: false, hidden: false }));

/** Asks the site. False when it can't tell: offline is not an update. */
export async function checkRelease(): Promise<boolean> {
  try {
    const r = await fetch("/version.json", { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!r.ok) return false;
    const { release } = (await r.json()) as { release?: unknown };
    const newer = typeof release === "string" && release !== RELEASE;
    if (newer) useRelease.setState({ newer: true, hidden: false });
    return newer;
  } catch {
    return false;
  }
}
