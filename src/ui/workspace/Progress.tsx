"use client";
/** What is being done for a message, step by step, and a word when it takes long. */
import { Fragment, useEffect, useState } from "react";
import { useProject } from "@/model/store";
import { useDerived } from "../derive";
import { useModel } from "../state";
import "./promise.css";
import { SLOW_MS, STEP_TEXT, useWork, workOf, workStep, type WorkStep } from "./work";

/** The step the open design's message is at, or null. */
export function useWorkStep(): WorkStep | null {
  const { project, issues } = useDerived();
  const openId = useProject((s) => s.openId);
  const work = useWork((s) => workOf(s, openId));
  const rev = useProject((s) => s.rev);
  const status = useModel((s) => s.status);
  const pieces = useModel((s) => s.pieces);
  const builtKey = useModel((s) => s.builtKey);
  const openedKey = useModel((s) => s.openedKey);
  return workStep(work, { openId, rev, project }, { status, pieces, builtKey, openedKey }, issues.length);
}

export function Progress({ step }: { step: WorkStep }) {
  const openId = useProject((s) => s.openId);
  const work = useWork((s) => workOf(s, openId));
  const [slow, setSlow] = useState(false);
  const since = work?.since;
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [since]);
  // A change to a bot that has its parts is read and then built: whether it changes any part is not known before.
  const steps: WorkStep[] = work?.hadParts ? ["reading", "building", "wiring"] : ["reading", "choosing", "building", "wiring"];
  return (
    <div className="pr-progress">
      <p className="pr-steps">
        {steps.map((s, i) => (
          <Fragment key={s}>
            {i > 0 && <span aria-hidden> → </span>}
            <span aria-current={s === step ? "step" : undefined}>{STEP_TEXT[s]}</span>
          </Fragment>
        ))}
        <span className="dots" aria-hidden>
          <i />
          <i />
          <i />
        </span>
      </p>
      {slow && work?.phase === "asking" && <p className="small">Still working on it. A slow answer can take up to half a minute.</p>}
    </div>
  );
}
