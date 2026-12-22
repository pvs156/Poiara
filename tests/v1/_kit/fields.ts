import type { ProjectDoc } from "@/model/project";

/** One good value per new field: the first version of each shape. */
export const GOOD: Required<Pick<ProjectDoc, "template" | "intake" | "costs" | "sourcing" | "substitutes" | "printer" | "measured" | "behavior" | "brief" | "sim" | "commission">> = {
  template: { id: "desk-clock", version: 1 },
  intake: {
    must: ["clock"],
    nice: ["face"],
    choice: "A big clock to keep time in view",
    budgetUsd: 40,
    skill: "new",
    tools: ["screwdriver"],
    ownsParts: "no",
    printerAccess: "own",
    wifi: "yes",
    canSolder: "unknown",
    confirmedAt: "2026-12-21T10:00:00.000Z",
  },
  costs: {
    supplier: "amazon",
    printing: "own",
    overrides: { amazon: { "esp32s3-devkitc1": 11.5 }, aliexpress: { "screws-m2x8": 0 } },
    haveExtras: ["screwdriver"],
    spoolUsd: 22,
    serviceQuoteUsd: 35,
    shippingUsd: 0,
    taxUsd: 3.2,
  },
  sourcing: {
    lines: {
      "esp32s3-devkitc1": { status: "ordered", qty: 1, specRev: 1, updatedAt: "2026-12-21T10:00:00.000Z" },
      "ips-2.4-st7789": { status: "mismatch", qty: 1, specRev: 2, updatedAt: "2026-12-21T10:00:00.000Z", failedChecks: ["driver"] },
    },
    dismissed: ["servo-sg90"],
  },
  substitutes: [{ from: "ips-2.4-st7789", to: "ips-1.69-st7789", at: "2026-12-21T10:00:00.000Z", checkpoint: "v-1" }],
  printer: { presetId: "generic-fdm", name: "Generic FDM", bed: { x: 220, y: 220, z: 220 }, nozzleMm: 0.4, material: "PLA", slicer: "PrusaSlicer" },
  measured: ["esp32s3-devkitc1", "ips-2.4-st7789"],
  brief: { exclude: [{ what: "motion", origin: "described", said: "no motion" }], rules: [], blocked: [] },
  behavior: {
    timeZone: "Europe/London",
    quietHours: { from: "22:00", to: "07:00" },
    rules: [
      { id: "r1", on: true, when: { kind: "startup" }, do: [{ kind: "happy" }] },
      { id: "r2", on: true, when: { kind: "at", time: "09:00", days: [1, 2, 3, 4, 5] }, do: [{ kind: "message", text: "Stand up" }, { kind: "sound", sound: "chime" }] },
      { id: "r3", on: false, when: { kind: "every", everyMin: 60, from: "09:00", to: "17:00", days: [0, 6] }, do: [{ kind: "nod" }] },
      { id: "r4", on: true, when: { kind: "button" }, do: [{ kind: "sound", sound: "alarm" }] },
      { id: "r5", on: true, when: { kind: "reminder" }, do: [{ kind: "happy" }] },
    ],
  },
  sim: {
    script: [
      { at: 0, type: "power-on" },
      { at: 5, type: "button", ms: 120 },
      { at: 10, type: "advance", minutes: 60 },
      { at: 20, type: "advance", time: "09:00" },
      { at: 30, type: "reminder-add", time: "10:30", text: "Call home" },
      { at: 40, type: "voice-hold", ms: 900 },
      { at: 50, type: "wifi-off" },
      { at: 60, type: "wifi-on" },
      { at: 70, type: "power-off" },
    ],
  },
  commission: {
    currentId: "wire-display",
    op: 2,
    revision: "b0a1b2c3d",
    checks: { "device.wifi": { status: "pass", source: "device", fp: "0a1b2c3d", at: "2026-12-21T10:00:00.000Z", detail: "192.168.1.20" }, "person.time": { status: "fail", source: "person", fp: "11112222", at: "2026-12-21T10:00:00.000Z" } },
    replaced: { "ips-2.4-st7789": "2026-12-21T10:00:00.000Z" },
  },
};
