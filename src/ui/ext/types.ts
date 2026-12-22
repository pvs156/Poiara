/**
 * The contract between the app's shared screens and the ten V1 streams. A stream never edits a shared screen: it
 * fills slots, registers tab panels and top-bar items, and listens for events, all from its own streams/<id>.tsx.
 */
import type { ComponentType } from "react";
import type { BomRow } from "@/derive/selectParts";
import type { GuideStep } from "@/guide/steps";
import type { PartId } from "@/model/ids";
import type { StreamId } from "@/model/v1/streams";
import type { TabId } from "@/model/v1/tabs";
import type { AppEvents } from "./events";

export type { StreamId };

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- a slot that takes no props
type NoProps = {};

/** Every slot, with the props its components get. */
export type SlotProps = {
  /** Beside the readiness badge. */
  "topbar.afterBadge": NoProps;
  /** The empty state, under the 3D preview and the "describe your bot" card. */
  "empty.main": NoProps;
  /** Banners above the parts table. */
  "parts.top": NoProps;
  /** Inline, after the part's role text. */
  "parts.rowBadge": { row: BomRow };
  /** Inside the row's "Details" disclosure (shown only when a stream fills this slot). */
  "parts.rowDetail": { row: BomRow };
  /** REPLACES the table footer total. Rendered inside <tfoot>: return one or more <tr> of three cells. */
  "parts.total": NoProps;
  "parts.bottom": NoProps;
  "export.top": NoProps;
  /** Extra lines in the pack list. Rendered inside the <ul>: return <li> elements. */
  "export.packList": NoProps;
  /** REPLACES the "about $N" text. Rendered inline, inside the parts-list <li>. */
  "export.costLine": NoProps;
  "export.bottom": NoProps;
  /** One section of the "My Workshop" dialog. */
  "workshop.section": NoProps;
  "guide.top": { step: GuideStep };
  /** Beside each part in the "Check your kit" step. */
  "guide.kitRow": { partId: PartId };
  /** REPLACES the body of the install step. */
  "guide.install": NoProps;
};
export type SlotId = keyof SlotProps;

/** The slots where only the owner's component is used, in place of the default content. */
export const REPLACES_OWNER: Partial<Record<SlotId, StreamId>> = { "parts.total": "d1", "export.costLine": "d1", "guide.install": "i" };

export type ExtTabId = "check" | "behavior" | "simulate";

export type StreamExt = {
  /** Panels for the tab ids this stream owns in EXT_TAB_OWNER. */
  tabs?: Partial<Record<ExtTabId, ComponentType<{ onGo: (t: TabId) => void }>>>;
  /** Buttons in the top bar. Each item renders its own button and its own dialog. */
  topbar?: Array<{ id: string; Item: ComponentType }>;
  slots?: { [K in SlotId]?: ComponentType<SlotProps[K]> };
  /** Rendered once inside Studio, for global effects (keyboard shortcuts, unload warnings). Renders nothing. */
  mount?: ComponentType;
  /** Reactions to app events. */
  on?: { [K in keyof AppEvents]?: (payload: AppEvents[K]) => void };
};
