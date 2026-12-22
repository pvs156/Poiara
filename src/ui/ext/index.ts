/**
 * The registry: the ten streams' extensions, in the fixed order a, b, c, d1, d2, e, f, g, h, i.
 * Ten static imports. No dynamic import, no registration at run time, no side effects in stream files.
 */
import type { ComponentType } from "react";
import { EXT_TAB_OWNER, TAB_IDS, type TabId } from "@/model/v1/tabs";
import type { StreamId } from "@/model/v1/streams";
import { REPLACES_OWNER, type ExtTabId, type SlotId, type SlotProps, type StreamExt } from "./types";
import { ext as a } from "./streams/a";
import { ext as b } from "./streams/b";
import { ext as c } from "./streams/c";
import { ext as d1 } from "./streams/d1";
import { ext as d2 } from "./streams/d2";
import { ext as e } from "./streams/e";
import { ext as f } from "./streams/f";
import { ext as g } from "./streams/g";
import { ext as h } from "./streams/h";
import { ext as i } from "./streams/i";

export type ExtEntry = { id: StreamId; ext: StreamExt };

export const EXT: ExtEntry[] = [
  { id: "a", ext: a },
  { id: "b", ext: b },
  { id: "c", ext: c },
  { id: "d1", ext: d1 },
  { id: "d2", ext: d2 },
  { id: "e", ext: e },
  { id: "f", ext: f },
  { id: "g", ext: g },
  { id: "h", ext: h },
  { id: "i", ext: i },
];

const isExtTab = (id: TabId): id is ExtTabId => id in EXT_TAB_OWNER;

/** The panel for a stream-owned tab, or null: a core tab, or its owner has not registered one. */
export function tabPanel(id: TabId, exts: ExtEntry[] = EXT): ComponentType<{ onGo: (t: TabId) => void }> | null {
  if (!isExtTab(id)) return null;
  return exts.find((x) => x.id === EXT_TAB_OWNER[id])?.ext.tabs?.[id] ?? null;
}

/** The tabs to show, in order: the core tabs, and each stream-owned tab whose owner has registered a panel. */
export function visibleTabs(exts: ExtEntry[] = EXT): TabId[] {
  return TAB_IDS.filter((id) => !isExtTab(id) || tabPanel(id, exts) !== null);
}

/** The components registered for a slot, in stream order. For a REPLACES slot: the owner's alone, if it has one. */
export function slotComponents<K extends SlotId>(name: K, exts: ExtEntry[] = EXT): { id: StreamId; Component: ComponentType<SlotProps[K]> }[] {
  const owner = REPLACES_OWNER[name];
  const out: { id: StreamId; Component: ComponentType<SlotProps[K]> }[] = [];
  for (const { id, ext } of exts) {
    const Component = ext.slots?.[name] as ComponentType<SlotProps[K]> | undefined;
    if (Component && (!owner || owner === id)) out.push({ id, Component });
  }
  return out;
}

export function slotFilled(name: SlotId, exts: ExtEntry[] = EXT): boolean {
  return slotComponents(name, exts).length > 0;
}

/** Every stream's top-bar items, in stream order. */
export function topbarItems(exts: ExtEntry[] = EXT): { key: string; id: StreamId; Item: ComponentType }[] {
  return exts.flatMap(({ id, ext }) => (ext.topbar ?? []).map((t) => ({ key: `${id}:${t.id}`, id, Item: t.Item })));
}

/** Every stream's mount component, in stream order. */
export function mounts(exts: ExtEntry[] = EXT): { id: StreamId; Mount: ComponentType }[] {
  return exts.flatMap(({ id, ext }) => (ext.mount ? [{ id, Mount: ext.mount }] : []));
}
