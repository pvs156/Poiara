"use client";
import { bomRows } from "@/derive/selectParts";
import { useDerived } from "../derive";

export function PartsStep() {
  const { project } = useDerived();
  const rows = bomRows(project.parts);
  const total = rows.reduce((a, r) => a + r.total, 0);
  return (
    <section>
      <h1>Parts</h1>
      <p className="lede">Off-the-shelf parts, no soldering. Everything plugs together with jumper wires.</p>
      <table className="bom">
        <thead>
          <tr>
            <th>Part</th>
            <th>Qty</th>
            <th>Price</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <td>
                <a href={r.link} target="_blank" rel="noreferrer">
                  {r.name}
                </a>
                <small>{r.role}</small>
              </td>
              <td>{r.qty}</td>
              <td>${r.total.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>Estimated total</td>
            <td />
            <td>${total.toFixed(2)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="note">Sizes come from datasheets. Measure your parts with calipers before printing.</p>
    </section>
  );
}
