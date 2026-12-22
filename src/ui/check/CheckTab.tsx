"use client";
import { useRef } from "react";
import { isMeasured, sizeText, withMeasured } from "@/check/measure";
import { countOf, countText, groupChecks, STATUS_WORD, stopsExport } from "@/check/reportText";
import type { Check } from "@/feasibility/types";
import { PART_IDS } from "@/model/ids";
import type { TabId } from "@/model/v1/tabs";
import { useProject } from "@/model/store";
import { useChecks } from "../ext/useChecks";
import { CheaperVariants } from "./CheaperVariants";
import { BUDGET_FIELD, ConstraintsCard, SOLDER_FIELD, WIFI_FIELD } from "./ConstraintsCard";
import { FixButton } from "./FixButton";

/** The question that settles each of these rows while it is unknown. */
const QUESTION: Record<string, string> = { "f.budget": BUDGET_FIELD, "f.soldering": SOLDER_FIELD, "f.online": WIFI_FIELD };

function goToQuestion(id: string) {
  const el = document.getElementById(id);
  (el instanceof HTMLInputElement ? el : el?.querySelector("button"))?.focus();
}

/** "I measured mine", for the f.measure.<part> rows. */
function MeasuredTick({ check }: { check: Check }) {
  const project = useProject((s) => s.project);
  const id = PART_IDS.find((p) => check.id === `f.measure.${p}`);
  if (!id) return null;
  return (
    <label className="check-tick">
      <input
        type="checkbox"
        checked={isMeasured(project, id)}
        onChange={(e) => {
          const s = useProject.getState();
          s.set({ measured: withMeasured(s.project, id, e.target.checked) });
        }}
      />
      I measured mine and it matches {sizeText(id)}
    </label>
  );
}

function Row({ check, onGo, onApplied }: { check: Check; onGo: (t: TabId) => void; onApplied: () => void }) {
  const answered = useProject((s) => s.project.intake?.wifi === "restricted") && check.id === "f.online";
  const question = check.status === "unknown" && !check.fix && !answered ? QUESTION[check.id] : undefined;
  return (
    <li className="check-row" data-check={check.id} data-status={check.status}>
      <span className="check-status">{STATUS_WORD[check.status]}</span>
      <div className="check-text">
        <strong>{check.label}</strong>
        {stopsExport(check) && <span className="check-stops">Stops export</span>}
        <p className="check-detail">{check.detail}</p>
        <MeasuredTick check={check} />
      </div>
      <div className="check-fix">
        {check.fix && <FixButton fix={check.fix} onGo={onGo} onApplied={onApplied} />}
        {question && (
          <button className="msg-btn" onClick={() => goToQuestion(question)}>
            Answer this
          </button>
        )}
      </div>
    </li>
  );
}

function Report({ onGo }: { onGo: (t: TabId) => void }) {
  const checks = useChecks();
  const hasParts = useProject((s) => s.project.parts.length > 0);
  const count = useRef<HTMLParagraphElement>(null);
  // The button that was pressed is gone with its row: go back to the count, which has just changed.
  const onApplied = () => count.current?.focus();
  return (
    <section>
      <h1>Check</h1>
      <p className="lede">What should work, what won&apos;t, and what only you can find out. It comes from catalogue and datasheet figures and your answers, not from a finished build.</p>
      {hasParts ? (
        <>
          <p className="check-count" data-testid="check-count" role="status" tabIndex={-1} ref={count}>
            <strong>{countText(checks)}</strong> <span className="check-muted">{countOf(checks, "pass")} pass</span>
          </p>
          <ConstraintsCard />
        </>
      ) : (
        <div className="check-empty">
          <p>This bot has no parts yet, so there is nothing to check. Ask for a feature in the chat, or tick one in Adjust on the Bot tab.</p>
          <button className="secondary" onClick={() => onGo("bot")}>
            Go to Bot
          </button>
        </div>
      )}
      {groupChecks(checks).map((g) => (
        <section key={g.group} className="check-group" aria-labelledby={`check-group-${g.group}`}>
          <h2 id={`check-group-${g.group}`}>{g.title}</h2>
          <ul>
            {g.checks.map((c) => (
              <Row key={c.id} check={c} onGo={onGo} onApplied={onApplied} />
            ))}
          </ul>
          {g.group === "budget" && <CheaperVariants onApplied={onApplied} />}
        </section>
      ))}
    </section>
  );
}

/** The Check tab: every stream's checks, with what to do about each. Another design starts with nothing half-asked. */
export function CheckTab({ onGo }: { onGo: (t: TabId) => void }) {
  const openId = useProject((s) => s.openId);
  return <Report key={openId} onGo={onGo} />;
}
