import { STATUS_TITLE } from "@/check/reportText";
import { blockersText, STATE_WORD, type DesignStatus } from "@/check/status";
import "./promise-check.css";

/** The five separate answers about a design, each with its state in a word and one sentence. */
export function StatusLines({ status }: { status: DesignStatus }) {
  return (
    <div className="stand" role="region" aria-label={STATUS_TITLE} data-testid="design-status">
      <p className="stand-title">
        <strong>{STATUS_TITLE}</strong> <span className="stand-blockers">{blockersText(status.blockers)}</span>
      </p>
      <ul className="stand-lines">
        {status.lines.map((l) => (
          <li key={l.id} data-status-line={l.id} data-state={l.state}>
            <span className="stand-state">{STATE_WORD[l.state]}</span>
            <span className="stand-text">
              <strong>{l.label}:</strong> {l.text}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
