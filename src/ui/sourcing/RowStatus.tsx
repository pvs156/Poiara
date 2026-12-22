"use client";
import { useState } from "react";
import type { BomRow } from "@/derive/selectParts";
import { useProject } from "@/model/store";
import { quantityText, specFor, wiresNeeded } from "@/sourcing/need";
import { STATUS_LABEL, failedTexts, statusOf, type PurchaseStatus } from "@/sourcing/status";
import { openChecks, order, receive, replacePart, reset, useChecksOpen } from "./actions";
import { Receiving } from "./Receiving";
import { SearchLinks } from "./SearchLinks";
import { SubstituteEntry } from "./SubstituteEntry";

const ORDER: PurchaseStatus[] = ["needed", "ordered", "received", "verified", "mismatch"];
/** These two are results: only the receiving checks set them. */
const FROM_CHECKS: PurchaseStatus[] = ["verified", "mismatch"];

function Failures({ texts }: { texts: string[] }) {
  if (!texts.length) return null;
  return (
    <ul>
      {texts.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
}

/** Where a part is on its way from the shop to the bench, under its name in the parts list. */
export function RowStatus({ row }: { row: BomRow }) {
  const { partId } = row;
  const project = useProject((s) => s.project);
  const openId = useProject((s) => s.openId);
  const { sourcing } = project;
  const spec = specFor(project, partId);
  const checking = useChecksOpen(partId);
  const status = statusOf(sourcing, partId);
  const qty = sourcing?.lines[partId]?.qty;
  const replacing = failedTexts(partId, sourcing?.replacing?.[partId], spec);

  /** The status picked over a result, until the builder says the result may go. */
  const [asked, setAsked] = useState<{ next: PurchaseStatus; openId: string } | null>(null);
  const asking = asked && asked.openId === openId && (status === "verified" || status === "mismatch") ? asked.next : null;

  const change = (next: PurchaseStatus) => {
    setAsked(null);
    if (next === "needed") reset(partId);
    else if (next === "ordered") order(partId);
    else if (next === "received") receive(partId);
  };
  // Ordering or receiving again after a mismatch keeps what failed; every other change forgets the result.
  const choose = (next: PurchaseStatus) => (status === "verified" || (status === "mismatch" && next === "needed") ? setAsked({ next, openId }) : change(next));

  return (
    <div className={`src-status src-is-${status}`} data-purchase={partId}>
      <div className="src-line">
        <select aria-label={`Purchase status: ${row.name}`} value={status} onChange={(e) => choose(e.target.value as PurchaseStatus)}>
          {ORDER.map((s) => (
            <option key={s} value={s} disabled={FROM_CHECKS.includes(s)}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        {wiresNeeded(project, partId) > 0 && <span className="src-hint">{quantityText(project, row)}</span>}
        {qty !== undefined && qty !== row.qty && status !== "mismatch" && <span className="src-hint">{qty} bought</span>}
        {status === "received" && !checking && (
          <button type="button" className="msg-btn strong" onClick={() => openChecks(partId)}>
            Check it
          </button>
        )}
        {(status === "verified" || status === "mismatch") && !checking && !asking && (
          <button type="button" className="msg-btn" onClick={() => openChecks(partId)}>
            Check again
          </button>
        )}
      </div>
      {asking && (
        <div className="src-ask" role="group" aria-label={`Change the status of ${row.name}?`}>
          <p>
            You checked this part. Change it to “{STATUS_LABEL[asking]}”? The result of your checks is then forgotten.
          </p>
          <div className="src-actions">
            <button type="button" className="msg-btn strong" onClick={() => change(asking)}>
              Change to {STATUS_LABEL[asking]}
            </button>
            <button type="button" className="msg-btn" onClick={() => setAsked(null)}>
              Keep the result
            </button>
          </div>
        </div>
      )}
      {checking && <Receiving partId={partId} name={row.name} />}
      {status === "mismatch" && !checking && (
        <div className="src-bad">
          <strong>Don&apos;t build with this one. This wasn&apos;t true:</strong>
          <Failures texts={failedTexts(partId, sourcing?.lines[partId]?.failedChecks, spec)} />
          <div className="src-actions">
            <button type="button" className="msg-btn strong" onClick={() => replacePart(partId)}>
              Order a replacement
            </button>
          </div>
          <SubstituteEntry partId={partId} quietWhenNone />
        </div>
      )}
      {replacing.length > 0 && (status === "needed" || status === "ordered") && (
        <div className="src-replace">
          <strong>The last one didn&apos;t match. Make sure of this before you buy:</strong>
          <Failures texts={replacing} />
          <SearchLinks links={row.links} />
        </div>
      )}
    </div>
  );
}
