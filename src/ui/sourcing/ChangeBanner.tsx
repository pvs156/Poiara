"use client";
import { getPart } from "@/catalog/parts";
import { useProject } from "@/model/store";
import { changeText, purchaseChanges, type PurchaseChange } from "@/sourcing/changes";
import { summaryOf } from "@/sourcing/status";
import { useInventory } from "@/stores/inventory";
import { buyMore, dismiss, receive, stillMatches } from "./actions";

/** Opens the part's checks and brings its row into view. */
function checkAgain(c: PurchaseChange) {
  receive(c.partId);
  document.querySelector(`[data-purchase="${c.partId}"]`)?.scrollIntoView?.({ block: "center" });
}

function Way({ c }: { c: PurchaseChange }) {
  const name = getPart(c.partId).name;
  const [label, act]: [string, () => void] =
    c.kind === "gone"
      ? ["Dismiss", () => dismiss(c)]
      : c.kind === "more"
        ? [`I ordered ${c.n} more`, () => buyMore(c.partId, c.n)]
        : c.kind === "spare"
          ? ["That's fine", () => dismiss(c)]
          : c.status === "ordered"
            ? ["It still matches", () => stillMatches(c.partId)]
            : ["Check again", () => checkAgain(c)];
  return (
    <button type="button" className="msg-btn" aria-label={`${label}: ${name}`} onClick={act}>
      {label}
    </button>
  );
}

/** Above the parts list: how far the shopping is, and what a design change did to parts already bought. */
export function ChangeBanner() {
  const project = useProject((s) => s.project);
  const inventory = useInventory((s) => s.data.items);
  const changes = purchaseChanges(project, inventory);
  if (!project.parts.length && !changes.length) return null;
  return (
    <>
      {project.parts.length > 0 && (
        <p className="src-summary">
          <strong>{summaryOf(project.parts, project.sourcing, inventory).text}</strong> Mark each part as you order it, then check it when it arrives.
        </p>
      )}
      {changes.length > 0 && (
        <div className="src-changes" role="region" aria-label="Parts you bought">
          <h2>Your shopping needs a look</h2>
          <ul>
            {changes.map((c) => {
              const t = changeText(c);
              return (
                <li key={`${c.kind}-${c.partId}`} data-change={c.partId}>
                  <span>
                    <strong>
                      {getPart(c.partId).name}: {t.title}
                    </strong>
                    <small>{t.detail}</small>
                  </span>
                  <Way c={c} />
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
