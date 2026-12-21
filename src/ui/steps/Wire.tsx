"use client";
import { useMemo } from "react";
import { wiringSvg, pinTable } from "@/derive/assignPins";
import { useDerived } from "../derive";

export function WireStep() {
  const { project } = useDerived();
  const svg = useMemo(() => wiringSvg(project.parts, project.pins), [project.parts, project.pins]);
  const rows = pinTable(project.pins);
  const hub = project.parts.some((l) => l.partId === "power-hub");
  return (
    <section>
      <h1>Wiring</h1>
      <p className="lede">Every wire, colour-coded. The build guide walks through these one part at a time.{hub && " Power and ground go through the power hub, so no two parts share a pin on the board."}</p>
      <div className="wiring" dangerouslySetInnerHTML={{ __html: svg }} />
      <table className="pins">
        <thead>
          <tr>{rows[0].map((h) => <th key={h}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.slice(1).map((r) => (
            <tr key={r.join("|")}>
              {r.map((c, i) => (
                <td key={i}>{i === 3 ? <span className={`swatch ${c}`} /> : null}{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
