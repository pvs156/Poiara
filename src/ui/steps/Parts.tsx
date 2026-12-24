"use client";
import { bomRows, drawLine } from "@/derive/selectParts";
import { SPEECH_SERVER_LINE, usesSpeechServer } from "@/catalog/features";
import { COUNTRIES, OTHER_NOTE, isCountry } from "@/catalog/regions";
import { solderLine } from "@/landing/claims";
import { useProject } from "@/model/store";
import { WIRE_LENGTH, wireToBuy } from "@/geometry/wiring";
import { useDerived } from "../derive";
import { useOpened } from "../state";
import { slotFilled } from "../ext";
import { Slot } from "../ext/Slot";

/** A body too big for the usual jumper wires needs longer ones. */
export function LongWires() {
  const opened = useOpened();
  const buy = opened && wireToBuy(opened.inside.routes);
  if (!buy || buy === WIRE_LENGTH) return null;
  return (
    <p className="note" role="note">
      This body is bigger than usual: buy {buy / 10} cm jumper wires, not {WIRE_LENGTH / 10} cm ones.
    </p>
  );
}

export function PartsStep() {
  const { project } = useDerived();
  const set = useProject((s) => s.set);
  const region = project.region ?? "US";
  const rows = bomRows(project.parts, region);
  const total = rows.reduce((a, r) => a + r.total, 0);
  const hasDetails = slotFilled("parts.rowDetail");
  return (
    <section>
      <h1>Parts</h1>
      <p className="lede">Off-the-shelf parts that plug together with jumper wires. {solderLine()}</p>
      {project.screenUpgradedAt && (
        <p className="note" role="status">
          Updated to the bigger 2.4-inch screen.
        </p>
      )}
      {project.partsUpgradedAt && (
        <p className="note" role="status">
          Updated to parts you can buy today, in a body they can be put together in.
        </p>
      )}
      {project.powerUpgradedAt && (
        <p className="note" role="status">
          Updated to power through the hub from a 5V 3A adapter.
        </p>
      )}
      <label className="region-pick">
        Buying in:{" "}
        <select value={region} onChange={(e) => isCountry(e.target.value) && set({ region: e.target.value })}>
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <LongWires />
      <Slot name="parts.top" />
      <table className="bom">
        <thead>
          <tr>
            <th>Part</th>
            <th>Qty</th>
            <th>US price</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <td>
                <a href={r.links[0].url} target="_blank" rel="noreferrer">
                  {r.name}
                </a>{" "}
                <a className="alt-link" href={r.links[1].url} target="_blank" rel="noreferrer">
                  {r.links[1].label}
                </a>
                <small>{r.role}</small>
                <Slot name="parts.rowBadge" row={r} />
                {hasDetails && (
                  <details className="row-details">
                    <summary>Details</summary>
                    <Slot name="parts.rowDetail" row={r} />
                  </details>
                )}
              </td>
              <td>{r.qty}</td>
              <td>${r.total.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <Slot
            name="parts.total"
            fallback={
              <tr>
                <td>Estimated total</td>
                <td />
                <td>${total.toFixed(2)}</td>
              </tr>
            }
          />
        </tfoot>
      </table>
      <p className="note" data-testid="draw-line">
        {drawLine(project.parts)}
      </p>
      {usesSpeechServer(project.features.filter((f) => f.enabled).map((f) => f.id)) && (
        <p className="note" data-testid="speech-line">
          {SPEECH_SERVER_LINE}
        </p>
      )}
      {region === "other" && <p className="note">{OTHER_NOTE}</p>}
      <p className="note">Part sizes are from Poiara&apos;s catalogue, not a datasheet. Measure your parts with calipers before printing.</p>
      <Slot name="parts.bottom" />
    </section>
  );
}
