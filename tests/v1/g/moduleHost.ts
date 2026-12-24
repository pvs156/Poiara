/** The bot's real behavior, button, buzzer and reminder files, compiled for this computer (host/module_host.cpp), for several test files. */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { behaviorImage } from "@/behavior/image";
import { settingsFor, type BotSettings } from "@/firmware/settings";
import type { Behavior } from "@/model/v1/behavior";
import type { FeatureId, StyleId } from "@/model/ids";
import { hostCpp, FIRMWARE_DIR } from "../_kit/hostCpp";
import { designWith } from "../_kit/docs";

const lines = (s: string) => s.split("\n").filter(Boolean);
const src = (f: string) => readFileSync(`${FIRMWARE_DIR}/${f}`, "utf8");
const REMINDER_POD: FeatureId[] = ["clock", "reminders", "alarm-sound", "dismiss-button"];

/** alert_start() and alert_stop() exactly as poiara.ino has them. */
function inoAlerts(): string {
  const ino = src("poiara.ino");
  const from = ino.indexOf("void alert_start(const char* text) {");
  const stop = ino.indexOf("void alert_stop() {");
  const to = ino.indexOf("\n}", stop) + 2;
  if (from < 0 || stop < from) throw new Error("alert_start/alert_stop moved in poiara.ino");
  const dir = mkdtempSync(join(tmpdir(), "poiara-ino-"));
  writeFileSync(join(dir, "ino_alerts.h"), ino.slice(from, to));
  return dir;
}
export const mod = hostCpp("tests/v1/g/host/module_host.cpp", { flags: ["-I", "tests/v1/g/host/shim", "-I", inoAlerts()] });

export type Bot = { run: (...steps: string[]) => string[]; all: (...steps: string[]) => string };
/** A bot with this design installed. Each run() is a power-up: only its stored bytes carry over. */
export function bot(behavior: Behavior | undefined, features: FeatureId[] = REMINDER_POD, styleId: StyleId = "pod"): Bot {
  return botWith(settingsFor({ ...designWith(features, styleId), behavior }));
}
/** The same with these very rules in its settings, also when the design check would leave one of them out. */
export function botAsIs(behavior: Behavior, features: FeatureId[] = REMINDER_POD): Bot {
  return botWith({ ...settingsFor(designWith(features, "pod")), beh: behaviorImage(behavior)! });
}
function botWith(settings: BotSettings): Bot {
  const file = mod.file(JSON.stringify(settings), "settings.json");
  const nvs = mod.file("", "nvs");
  const run = (...steps: string[]) => {
    const r = mod.run(file, nvs, ...steps);
    if (r.status !== 0) throw new Error(`${r.status}: ${r.stderr}`);
    return lines(r.stdout).map((l) => l.slice(l.indexOf(" |") + 2).trim());
  };
  return { run, all: (...steps) => run(...steps).join("\n") };
}
