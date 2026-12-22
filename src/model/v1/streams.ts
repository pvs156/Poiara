/**
 * The ten V1 streams, in the one fixed order every registry uses (UI slots, pack contributors, checks, events).
 * A leaf file: it imports nothing, so pure folders and the UI can both use it.
 */
export const STREAM_IDS = ["a", "b", "c", "d1", "d2", "e", "f", "g", "h", "i"] as const;
export type StreamId = (typeof STREAM_IDS)[number];
