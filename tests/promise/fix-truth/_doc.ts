/** A stretch reminder at 3 PM and at 4 PM, on a bot this browser installed. */
import type { LocalDesign } from "@/model/designs";
import type { ProjectDoc } from "@/model/project";
import type { PendingInstall } from "@/devices/types";
import { designSnapshot } from "@/model/v1/revision";
import { designWith } from "../../v1/_kit/docs";
import { AT, LATER, MAC_A } from "../../v1/i/fixtures";

export const ZONE = "America/New_York";
export const rules = (time: string) => ({ timeZone: ZONE, rules: [{ id: "stretch", on: true, when: { kind: "at" as const, time, days: [1, 2, 3, 4, 5] }, do: [{ kind: "message" as const, text: "Stretch" }] }] });
export const at = (time: string): ProjectDoc => ({ ...designWith(["clock", "face"], "retro-tv", "a stretch tv"), layout: "zones", behavior: rules(time) });
export const THREE = at("15:00");
export const FOUR = at("16:00");
export const design = (doc: ProjectDoc): LocalDesign => ({ id: "d-1", name: "Clocky", doc, updatedAt: AT, baseUpdatedAt: null, dirty: true });
export const unfinished = (mac = MAC_A): PendingInstall => ({ mac, version: "abc1234", startedAt: LATER, designId: "d-1", designName: "Clocky", snapshot: designSnapshot(THREE) });
