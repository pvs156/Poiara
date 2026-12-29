"use client";
import { useMemo } from "react";
import { FEATURES } from "@/catalog/features";
import { colourName } from "@/landing/tones";
import { diffVersions } from "@/history/diff";
import type { RuleChange } from "@/history/rules";
import type { Version } from "@/history/types";
import { notCounted, partsCents } from "@/history/version";
import { designSnapshot } from "@/model/v1/revision";
import { useProject } from "@/model/store";
import { useHistory, versionsOf } from "@/stores/history";
import { usd, when } from "./actions";

const CHANGE = { added: "Added", removed: "Removed", changed: "Quantity changed" } as const;
const ruleLine = (r: RuleChange) => (r.change === "changed" ? `${r.name}: ${r.parts.map((p) => `${p.from} → ${p.to}`).join("; ") || "changed"}` : `${CHANGE[r.change]} ${r.name}, ${r.now}`);
const num = (n: number) => String(+n.toFixed(2));

/** What the open design has that a saved version hadn't, and the other way round. */
export function Compare({ versionId }: { versionId: string }) {
  const project = useProject((s) => s.project);
  const openId = useProject((s) => s.openId);
  const version = useHistory((s) => versionsOf(openId, s.data).find((v) => v.id === versionId));
  if (!version) return <p className="note">That version isn&apos;t there any more.</p>;
  return <Differences version={version} project={project} />;
}

function Differences({ version, project }: { version: Version; project: ReturnType<typeof useProject.getState>["project"] }) {
  const d = useMemo(() => diffVersions(version, { snapshot: designSnapshot(project), partsCents: partsCents(project.parts) }), [version, project]);
  const unpriced = notCounted([...version.snapshot.parts, ...project.parts]);
  const names = (ids: typeof d.features.added) => ids.map((id) => FEATURES[id].name).join(", ");
  const behavior = [...d.rules.map((r) => ({ id: r.id, text: ruleLine(r) })), ...(d.behavior?.settings ? [{ id: "", text: "Quiet hours or time zone changed" }] : [])];
  return (
    <div className="hist-compare">
      <h3>What changed since &ldquo;{version.label}&rdquo;</h3>
      <p className="note">Saved {when(version.createdAt)}, compared with your design as it is now.</p>
      {d.same && <p>Nothing differs: this is your design as it is now.</p>}
      <table className="hist-totals">
        <caption>Parts total, US catalogue estimate</caption>
        <tbody>
          <tr>
            <th scope="row">Then</th>
            <td>{usd(d.fromCents)}</td>
          </tr>
          <tr>
            <th scope="row">Now</th>
            <td>{usd(d.toCents)}</td>
          </tr>
          <tr>
            <th scope="row">Difference</th>
            <td className="hist-delta">{d.deltaCents === 0 ? "none" : `${d.deltaCents > 0 ? "+" : "−"}${usd(Math.abs(d.deltaCents))}`}</td>
          </tr>
        </tbody>
      </table>
      {unpriced.length > 0 && <p className="note">Not counted, no price yet: {unpriced.join(", ")}.</p>}
      {d.pricesMoved && <p className="note">Catalogue prices have changed since this version was saved, so the totals may not add up from the prices below.</p>}
      {d.parts.length > 0 && (
        <table className="hist-parts">
          <caption>Parts</caption>
          <thead>
            <tr>
              <th scope="col">Part</th>
              <th scope="col">Then</th>
              <th scope="col">Now</th>
              <th scope="col">Price each</th>
            </tr>
          </thead>
          <tbody>
            {d.parts.map((p) => (
              <tr key={p.partId}>
                <td>
                  <strong className="hist-change">{CHANGE[p.change]}</strong> {p.name}
                </td>
                <td>{p.fromQty}</td>
                <td>{p.toQty}</td>
                <td>{notCounted([p]).length ? "No price yet" : usd(p.unitCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {(d.features.added.length > 0 || d.features.removed.length > 0) && (
        <>
          <h4>Features</h4>
          <ul>
            {d.features.added.length > 0 && <li>Added: {names(d.features.added)}</li>}
            {d.features.removed.length > 0 && <li>Removed: {names(d.features.removed)}</li>}
          </ul>
        </>
      )}
      {(d.body || d.sizes.length > 0 || d.colour) && (
        <>
          <h4>Body</h4>
          <ul>
            {d.body && (
              <li>
                Body: {d.body.from} → {d.body.to}
              </li>
            )}
            {d.sizes.map((s) => (
              <li key={s.label}>
                {s.label}: {num(s.from)} → {num(s.to)} {s.unit}
              </li>
            ))}
            {d.colour && (
              <li>
                Colour: <Swatch hex={d.colour.from} /> → <Swatch hex={d.colour.to} />
              </li>
            )}
          </ul>
        </>
      )}
      {d.pins.length > 0 && (
        <>
          <h4>Wiring</h4>
          <ul className="hist-wires">
            {d.pins.map((p) => (
              <li key={`${p.partId} ${p.pin}`}>
                {p.part}, {p.pin}: {p.from ?? "no wire"} → {p.to ?? "no wire"}
              </li>
            ))}
          </ul>
        </>
      )}
      {behavior.length > 0 && (
        <>
          <h4>Behavior</h4>
          <ul>
            {behavior.map((b) => (
              <li key={b.id}>{b.text}</li>
            ))}
          </ul>
        </>
      )}
      {d.other.length > 0 && <p className="note">Also different: {d.other.join(", ").toLowerCase()}.</p>}
    </div>
  );
}

function Swatch({ hex }: { hex: string }) {
  return (
    <span className="hist-colour">
      <span aria-hidden className="hist-swatch" style={{ background: hex }} />
      {colourName(hex)}
    </span>
  );
}
