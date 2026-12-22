"use client";
import { useMemo, useState, type ReactNode } from "react";
import { getPart } from "@/catalog/parts";
import { SUBSTITUTES, partWord } from "@/catalog/substitutes";
import { formatUsd } from "@/cost/estimate";
import { isBuilt } from "@/model/built";
import type { PartId } from "@/model/ids";
import { useProject } from "@/model/store";
import { acquiredQty } from "@/model/v1/sourcing";
import { STATUS_LABEL, statusOf } from "@/sourcing/status";
import { piecesText } from "@/substitution/pieces";
import { previewSubstitute, type SubstitutePreview } from "@/substitution/preview";
import { makeSwap } from "./substituteActions";

const sizeText = (s: SubstitutePreview["size"]["before"]) => `${s.join(" × ")} mm`;

function priceText(cents: number): string {
  if (!cents) return "The same price. US catalogue estimate.";
  return `About ${formatUsd(Math.abs(cents))} ${cents < 0 ? "less" : "more"}. US catalogue estimate.`;
}

function Row({ name, now, next }: { name: string; now: ReactNode; next?: ReactNode }) {
  return (
    <tr>
      <th scope="row">{name}</th>
      {next === undefined ? (
        <td colSpan={2}>{now}</td>
      ) : (
        <>
          <td data-col="Now">{now}</td>
          <td data-col="After">{next}</td>
        </>
      )}
    </tr>
  );
}

function Changes({ p }: { p: SubstitutePreview }) {
  const { before, after } = p.connectorPins;
  const same = before.length === after.length && before.every((x) => after.includes(x));
  return (
    <table className="sub-table">
      <thead>
        <tr>
          <th scope="col">What changes</th>
          <th scope="col">Now</th>
          <th scope="col">After</th>
        </tr>
      </thead>
      <tbody>
        <Row name="Size" now={sizeText(p.size.before)} next={sizeText(p.size.after)} />
        <Row name="Mounting" now={p.mounting.before} next={p.mounting.after} />
        <Row name="Pins" now={before.join(", ") || "None"} next={same ? "Same labels" : after.join(", ") || "None"} />
        <Row
          name="Wires"
          now={
            p.pinChanges.length ? (
              <ul>
                {p.pinChanges.map((c) => (
                  <li key={c.pin}>
                    {c.pin}: {c.before ?? "no wire"} → {c.after ?? "no wire"}
                  </li>
                ))}
              </ul>
            ) : (
              "No wire moves to another board pin."
            )
          }
        />
        <Row name="Software" now={p.settingsChange ? "The bot's settings change, so it needs an install after the swap." : "Nothing to install again."} />
        <Row name="Price" now={priceText(p.priceDeltaCents)} />
        {p.powerUnknown && <Row name="Power" now="No current figure for this part yet. The “Draws about” line below the list leaves it out." />}
        <Row name="Body" now={p.bodyNote ? `${p.bodyNote}.` : "Stays the same size."} />
        <Row name="Print again" now={p.affectedPieces.length ? piecesText(p.affectedPieces) : "Nothing"} />
        <Row name="Guide" now={p.stepsToUntick.length ? `Do these steps again: ${p.stepsToUntick.map((s) => s.title).join(", ")}` : "No step you ticked changes."} />
      </tbody>
    </table>
  );
}

/** What swapping this part would change. Nothing is written until "Use this". */
export function SubstitutePanel({ partId, onClose }: { partId: PartId; onClose: () => void }) {
  const project = useProject((s) => s.project);
  const p = useMemo(() => previewSubstitute(project, partId, SUBSTITUTES), [project, partId]);
  const [failed, setFailed] = useState<string[]>([]);
  if (!p.option) return null;
  const refusals = p.refusals.length ? p.refusals : failed;

  const use = () => {
    const why = makeSwap(partId);
    setFailed(why);
    if (why.length) return;
    onClose();
    // This row is gone now: take the builder to the one that says what happened.
    requestAnimationFrame(() => {
      const row = document.querySelector<HTMLElement>(".sub-row");
      row?.scrollIntoView?.({ block: "center" });
      row?.focus({ preventScroll: true });
    });
  };

  return (
    <div className="sub-panel" role="group" aria-label={`Swap preview: ${partWord(p.option.to)}`}>
      <p className="sub-panel-title">
        {partWord(partId)} → {partWord(p.option.to)}
      </p>
      <p className="sub-label">{p.option.label}</p>
      {refusals.length ? (
        <div role="alert" className="sub-refused">
          {refusals.map((r) => (
            <p key={r}>{r}</p>
          ))}
        </div>
      ) : (
        <>
          <Changes p={p} />
          {acquiredQty(project.sourcing, partId) > 0 && (
            <p className="sub-bought">
              You marked the {partWord(partId)} as “{STATUS_LABEL[statusOf(project.sourcing, partId)]}”. This design won&apos;t use it after the swap: cancel or return it, or keep it for another bot.
            </p>
          )}
          {isBuilt(project) && <p className="sub-built">You will need to reprint these pieces and reinstall.</p>}
        </>
      )}
      <div className="src-actions">
        {!refusals.length && (
          <button type="button" className="msg-btn strong" onClick={use}>
            {getPart(partId).category === "display" ? "Use this screen" : "Use this part"}
          </button>
        )}
        <button type="button" className="msg-btn" onClick={onClose}>
          {refusals.length ? "Close" : "Cancel"}
        </button>
      </div>
    </div>
  );
}
