"use client";
import { useMemo, useState } from "react";
import { designTimeZone } from "@/behavior/settings";
import { getPart } from "@/catalog/parts";
import { bomRows } from "@/derive/selectParts";
import type { ProjectDoc } from "@/model/project";
import { settingsFor, settingsSummary, timeZoneNote } from "@/firmware/settings";
import { robotName } from "@/firmware/robotName";
import { useFirmware } from "@/firmware/useFirmware";
import { useDerived } from "../derive";
import { useDesignName } from "../make/useDesignName";

export const FIRMWARE_SOURCE_URL = "https://github.com/pvs156/Poiara/tree/main/firmware/poiara";

const LABEL = { loading: "Checking the firmware", ready: "Firmware available", missing: "Firmware not available right now" } as const;

const wiringCsv = (doc: ProjectDoc) => ["part,pin,goes to,wire", ...doc.pins.map((p) => [getPart(p.partId).name, p.partPin, p.boardPin, p.color].map(cell).join(","))].join("\n");
const partsCsv = (doc: ProjectDoc) => ["part,how many,US price", ...bomRows(doc.parts, "US").map((r) => [getPart(r.partId).name, r.qty, r.total.toFixed(2)].map(cell).join(","))].join("\n");
const cell = (v: string | number) => (/[",]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v));

/** One line of a file, with its name and its value told apart. The text itself is unchanged. */
function Line({ n, text }: { n: number; text: string }) {
  const m = text.match(/^(\s*)("[^"]+")(:\s*)(.*)$/);
  return (
    <div data-n={n}>
      {m ? (
        <>
          {m[1]}
          <b>{m[2]}</b>
          {m[3]}
          <u>{m[4]}</u>
        </>
      ) : (
        text
      )}
      {"\n"}
    </div>
  );
}

/** What Poiara wrote for this robot: the settings its software runs on, and the wiring and parts as plain files. */
export function CodeStep() {
  const { project } = useDerived();
  const { state } = useFirmware();
  const [file, setFile] = useState(0);
  const timeZone = designTimeZone(project, Intl.DateTimeFormat().resolvedOptions().timeZone);
  const designName = useDesignName();
  const settings = useMemo(() => settingsFor(project, { timeZone, name: robotName(project, designName) }), [project, timeZone, designName]);
  const tzNote = timeZoneNote(timeZone);
  const files = [
    { name: "settings.json", text: JSON.stringify(settings, null, 2) },
    { name: "wiring.csv", text: wiringCsv(project) },
    { name: "parts.csv", text: partsCsv(project) },
  ];
  return (
    <section>
      <div className="mk-files" role="group" aria-label="Files">
        {files.map((f, i) => (
          <button key={f.name} aria-pressed={i === file} onClick={() => setFile(i)}>
            {f.name}
          </button>
        ))}
      </div>
      <pre className="code" tabIndex={0} aria-label={files[file].name}>
        {files[file].text.split("\n").map((l, i) => (
          <Line key={i} n={i + 1} text={l} />
        ))}
      </pre>
      <div className="mk-about">
        <p data-testid="settings-summary">{settingsSummary(settings)}</p>
        <p data-testid="install-zone">
          Time zone to install: {timeZone}, {project.behavior?.timeZone ? "set on the Behavior tab" : "from this browser"}.
        </p>
        {tzNote && (
          <p className="issue" role="note">
            {tzNote}
          </p>
        )}
        <p>
          Every robot runs the same{" "}
          <a href={FIRMWARE_SOURCE_URL} target="_blank" rel="noreferrer">
            open firmware
          </a>
          , and these settings make it yours. <span data-testid="firmware-status">{LABEL[state]}</span>.
        </p>
      </div>
    </section>
  );
}
