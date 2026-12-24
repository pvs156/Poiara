"use client";
/**
 * Beside the model: what will it do, what do I need, can I build it. It needs no model, so it is there while one is
 * being built. One primary action at a time: the next useful step for the design as it is.
 */
import { useMemo, useState, type ReactNode } from "react";
import { freshWhen } from "@/behavior/preset";
import { messageOf, sayRule } from "@/behavior/say";
import { allowanceOf, allowanceText } from "@/cost/allowance";
import { formatUsd } from "@/cost/estimate";
import { useProject } from "@/model/store";
import type { Rule } from "@/model/v1/behavior";
import { factsOf, planRuleRun, runTimeline, shownAt } from "@/sim/ruleRun";
import { viewAt } from "@/sim/engine";
import { MAX_TEXT, plain } from "../behavior/RuleRow";
import { useEstimate } from "../cost/useEstimate";
import { useDerived } from "../derive";
import { useChecks } from "../ext/useChecks";
import { BotScreen } from "../sim/BotScreen";
import { TAB_LABEL } from "../state";
import { GrowToFit } from "../steps/GrowToFit";
import { FixButton } from "../check/FixButton";
import { exportBlockers, type Blocker } from "./blockers";
import { editDesign } from "./editDesign";
import { openChat, openRule, openTab } from "./open";
import { Progress, useWorkStep } from "./Progress";
import { doesText, doingOf, sayingInstead, shortWhen, withMessage, type Doing } from "./promise";
import "./promise.css";

/** The event as the bot's screen will show it, and its message, edited in place. */
function Event({ rule }: { rule: Rule }) {
  const doc = useProject((s) => s.project);
  /** What is being typed. The rule changes once the box is left, so half a message is never saved. */
  const [draft, setDraft] = useState<string | null>(null);
  const [refused, setRefused] = useState<string[]>([]);
  const said = messageOf(rule);
  const shown = useMemo(() => {
    const d = draft === null ? doc : withMessage(doc, rule, draft);
    const run = planRuleRun(d, rule.id);
    if ("why" in run) return null;
    const t = runTimeline(d, run);
    return { view: viewAt(t, shownAt(t, run.at)), facts: factsOf(t, run.at), kit: t.kit };
  }, [doc, rule, draft]);
  const save = () => {
    const text = draft?.trim();
    setDraft(null);
    if (!text || text === said) return;
    setRefused(editDesign([{ kind: "set_rule", id: rule.id, on: rule.on, when: rule.when, do: sayingInstead(rule, text).do }]));
  };
  return (
    <>
      <p className="pr-event">
        <strong>{sayRule(rule)}</strong> <span>{shortWhen(rule.when)}</span>
      </p>
      <div className="pr-glance">
        {shown?.kit.screen && (
          <div className="pr-screen">
            <BotScreen view={shown.view} kind={shown.kit.screen} time={{ ms: 0, blinkS: shown.kit.blink }} />
          </div>
        )}
        {said !== null && (
          <label className="pr-message">
            <span>What the screen says</span>
            <input
              type="text"
              className="beh-text"
              aria-label="What the screen says"
              maxLength={MAX_TEXT}
              value={draft ?? said}
              onChange={(e) => setDraft(plain(e.target.value))}
              onBlur={save}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) save();
                if (e.key === "Escape") setDraft(null);
              }}
            />
          </label>
        )}
      </div>
      {refused.map((r) => (
        <p key={r} className="issue" role="alert">
          {r}
        </p>
      ))}
      {shown && (
        <p className="pr-quiet">
          {[shown.facts.sound, shown.facts.motion, shown.facts.stays].filter(Boolean).join(" · ")}
        </p>
      )}
    </>
  );
}

function Doings({ doing }: { doing: Doing }) {
  const doc = useProject((s) => s.project);
  const [refused, setRefused] = useState<string[]>([]);
  const edit = (rule: Rule, label: string, className: string) => (
    <button className={className} onClick={() => openRule("edit-rule", rule.id)}>
      {label}
    </button>
  );
  switch (doing.kind) {
    case "empty":
      return (
        <>
          <p>Nothing yet. Say what it should do, and Poiara picks the parts.</p>
          <button className="primary" onClick={openChat}>
            Describe it in the chat
          </button>
        </>
      );
    case "event": {
      const run = planRuleRun(doc, doing.rule.id);
      return (
        <>
          <Event key={doing.rule.id} rule={doing.rule} />
          <div className="pr-buttons">
            {!("why" in run) && (
              <button className="primary" onClick={() => openRule("preview-rule", doing.rule.id)}>
                Preview {run.label}
              </button>
            )}
            {edit(doing.rule, "Edit schedule", "msg-btn")}
          </div>
          {doing.others > 0 && (
            <p className="pr-quiet">
              {doing.others} more rule{doing.others === 1 ? "" : "s"}
              {doing.waiting && ", one that won't run yet"}.{" "}
              <button className="linkish" onClick={() => (doing.waiting ? openRule("edit-rule", doing.waiting.id) : openTab("behavior"))}>
                {doing.waiting ? "Look at it" : "See all"}
              </button>
            </p>
          )}
        </>
      );
    }
    case "fix":
      return (
        <>
          <p>
            {sayRule(doing.rule)} can&apos;t run yet. {doing.why}
          </p>
          {edit(doing.rule, "Fix the rule", "primary")}
        </>
      );
    case "draft":
      return (
        <>
          <p>
            {sayRule(doing.rule)} is a draft that is off ({shortWhen(doing.rule.when)}). Check the time, then turn it on.
          </p>
          {edit(doing.rule, "Set the time", "primary")}
        </>
      );
    case "plain":
      return (
        <>
          <p>
            {doesText(doc)}
            {doing.canAdd && " It can show you a message at a set time too."}
          </p>
          {doing.canAdd && (
            <button className="primary" onClick={() => setRefused(editDesign([{ kind: "set_rule", on: true, when: freshWhen("at", doc.behavior), do: [{ kind: "message", text: "Time to stretch" }], origin: "settings" }]))}>
              Add a message
            </button>
          )}
          {refused.map((r) => (
            <p key={r} className="issue" role="alert">
              {r}
            </p>
          ))}
        </>
      );
  }
}

function Needs() {
  const { doc, estimate } = useEstimate();
  const said = doc.intake?.budgetUsd;
  const budget = typeof said === "number" ? said : null;
  const a = allowanceOf(estimate, budget ?? 0);
  return (
    <>
      <p>
        {budget !== null
          ? allowanceText(a)
          : `Priced parts are about ${formatUsd(a.knownCents)}.${a.unpriced.length ? ` ${a.unpriced.length} thing${a.unpriced.length === 1 ? " has" : "s have"} no price yet, so the full cost isn't known.` : ""}`}
      </p>
      <button className="msg-btn" onClick={() => openTab("parts")}>
        Review costs
      </button>
    </>
  );
}

/** What is wrong and the control that fixes it. The Bot tab's own problems are fixed right here or in Adjust. */
function BlockerRow({ b, fits }: { b: Blocker; fits: boolean }) {
  return (
    <li>
      <span>{b.text}</span>
      {b.fix ? (
        <FixButton fix={b.fix} onGo={openTab} onApplied={() => {}} />
      ) : b.tab !== "bot" ? (
        <button className="msg-btn" onClick={() => openTab(b.tab)}>
          Fix on {TAB_LABEL[b.tab]}
        </button>
      ) : fits ? (
        <span className="small">Change it in Adjust, above the model.</span>
      ) : (
        <GrowToFit />
      )}
    </li>
  );
}

function Buildable({ blockers, primary }: { blockers: Blocker[]; primary: boolean }) {
  const { issues, pinError } = useDerived();
  if (!blockers.length)
    return (
      <>
        <p>Nothing found that stops you. It is still a preview design: print the fit test before the whole body.</p>
        <button className={primary ? "primary" : "msg-btn"} onClick={() => openTab("export")}>
          Get the files
        </button>
      </>
    );
  return (
    <>
      <p>
        <strong>
          {blockers.length} thing{blockers.length === 1 ? "" : "s"} to fix first
        </strong>
      </p>
      <ul className="pr-blockers">
        {blockers.map((b) => (
          <BlockerRow key={b.text} b={b} fits={!issues.length || b.text === pinError} />
        ))}
      </ul>
    </>
  );
}

const Question = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h2>{title}</h2>
    {children}
  </section>
);

export function PromisePanel() {
  const d = useDerived();
  const blockers = exportBlockers(d, useChecks());
  const step = useWorkStep();
  const [now] = useState(() => new Date());
  const doing = useMemo(() => doingOf(d.project, now), [d.project, now]);
  const empty = doing.kind === "empty";
  if (empty && step)
    return (
      <div className="pr-working" role="status">
        <Progress step={step} />
      </div>
    );
  const acts = doing.kind !== "plain" || doing.canAdd;
  return (
    <aside className="promise" aria-label="Your bot at a glance">
      <Question title="What will it do?">
        <Doings doing={doing} />
      </Question>
      {!empty && (
        <>
          <Question title="What do I need?">
            <Needs />
          </Question>
          <Question title="Can I build it?">
            <Buildable blockers={blockers} primary={!acts} />
          </Question>
        </>
      )}
    </aside>
  );
}
