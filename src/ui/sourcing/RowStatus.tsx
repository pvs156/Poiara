"use client";
import type { BomRow } from "@/derive/selectParts";
import { useProject } from "@/model/store";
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
  const sourcing = useProject((s) => s.project.sourcing);
  const checking = useChecksOpen(partId);
  const status = statusOf(sourcing, partId);
  const qty = sourcing?.lines[partId]?.qty;
  const replacing = failedTexts(partId, sourcing?.replacing?.[partId]);

  const choose = (next: PurchaseStatus) => {
    if (next === "needed") reset(partId);
    else if (next === "ordered") order(partId);
    else if (next === "received") receive(partId);
  };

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
        {qty !== undefined && qty !== row.qty && status !== "mismatch" && <span className="src-hint">{qty} bought</span>}
        {status === "received" && !checking && (
          <button type="button" className="msg-btn strong" onClick={() => openChecks(partId)}>
            Check it
          </button>
        )}
        {(status === "verified" || status === "mismatch") && !checking && (
          <button type="button" className="msg-btn" onClick={() => openChecks(partId)}>
            Check again
          </button>
        )}
      </div>
      {checking && <Receiving partId={partId} name={row.name} />}
      {status === "mismatch" && !checking && (
        <div className="src-bad">
          <strong>Don&apos;t build with this one. This wasn&apos;t true:</strong>
          <Failures texts={failedTexts(partId, sourcing?.lines[partId]?.failedChecks)} />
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
