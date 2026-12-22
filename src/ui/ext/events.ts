/**
 * App events: how one stream reacts to another stream's action without importing it. Streams do not add event types.
 * The snapshot in a payload is the design as it was when the action ran, not the live doc.
 */
import type { DesignSnapshot } from "@/model/v1/revision";
import type { StreamExt } from "./types";
import type { StreamId } from "@/model/v1/streams";
// A cycle with ./index (which imports the stream files, which may import `emit`): safe, because EXT is only read
// when an event is emitted, never while the modules load.
import { EXT } from "./index";

type Recorded = { designId: string; revision: string; snapshot: DesignSnapshot; at: string };

export type AppEvents = {
  /** The build pack was downloaded. Emitted by the Export tab. */
  "pack:downloaded": Recorded;
  /** An install to a bot finished. Emitted by the install panel (stream I). */
  "install:succeeded": Recorded & { firmwareVersion: string; mac: string | null; timeZone: string };
  /** The first part was marked Ordered at a new revision. Emitted by stream D2. */
  "parts:bought": Recorded;
};

/** Calls each stream's listener for this event, in stream order. A listener that throws is caught and logged. */
export function emitTo<K extends keyof AppEvents>(exts: { id: StreamId; ext: StreamExt }[], type: K, payload: AppEvents[K]): void {
  for (const { id, ext } of exts) {
    const listener = ext.on?.[type] as ((p: AppEvents[K]) => void) | undefined;
    if (!listener) continue;
    try {
      listener(payload);
    } catch (err) {
      console.error(`[ext] stream ${id}'s listener for ${type} failed`, err);
    }
  }
}

export function emit<K extends keyof AppEvents>(type: K, payload: AppEvents[K]): void {
  emitTo(EXT, type, payload);
}
