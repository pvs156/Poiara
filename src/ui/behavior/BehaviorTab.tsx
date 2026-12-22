"use client";
/** The Behavior tab: the bot's rules, its quiet hours and its time zone. Every change is saved with the design. */
import { useEffect, useMemo, useState } from "react";
import { INSTALL_COPY } from "@/behavior/describe";
import { hydrationReminder, newRule, newRuleId, PRESET_NAME } from "@/behavior/preset";
import { validateBehavior } from "@/behavior/validate";
import { useProject } from "@/model/store";
import { MAX_RULES, type Behavior, type Rule } from "@/model/v1/behavior";
import type { TabId } from "@/model/v1/tabs";
import { useUi } from "../state";
import { allowedPart, cantDo, cantWhen } from "./exclusions";
import { RuleRow } from "./RuleRow";
import { QuietHours, ZonePicker } from "./TimeSettings";

const NONE: Behavior = { rules: [] };
/** A behavior with nothing in it is left out of the design, as if it had never been opened. */
const tidy = (b: Behavior): Behavior | undefined => (b.rules.length || b.quietHours || b.timeZone ? b : undefined);

export function BehaviorTab({ onGo }: { onGo: (t: TabId) => void }) {
  const doc = useProject((s) => s.project);
  const openId = useProject((s) => s.openId);
  const [deleted, setDeleted] = useState<{ rule: Rule; at: number; openId: string | null } | null>(null);
  const issues = useMemo(() => validateBehavior(doc), [doc]);
  const behavior = doc.behavior ?? NONE;
  const { rules } = behavior;
  // From the store as it is now, so two quick edits don't undo each other.
  const update = (change: (b: Behavior) => Behavior) => useProject.getState().set({ behavior: tidy(change(useProject.getState().project.behavior ?? NONE)) });
  const add = (make: (id: string) => Rule) => update((b) => (b.rules.length < MAX_RULES ? { ...b, rules: [...b.rules, make(newRuleId(b))] } : b));

  // "Edit schedule" in the chat, or on the Bot tab: to that rule, with the cursor where its time is.
  const { jump, setJump } = useUi();
  useEffect(() => {
    if (jump?.to !== "edit-rule") return;
    setJump(null);
    const row = document.getElementById(`rule-${jump.ruleId}`);
    row?.scrollIntoView?.({ block: "center" });
    (row?.querySelector<HTMLElement>(".beh-time") ?? row?.querySelector<HTMLElement>(".beh-select"))?.focus({ preventScroll: true });
  }, [jump, setJump]);

  if (!doc.parts.length && !rules.length)
    return (
      <section>
        <h1>Behavior</h1>
        <p className="lede">This bot has no parts yet. Once it has a screen, a sound or a button, you can give it rules here.</p>
        <button className="secondary" onClick={() => onGo("bot")}>
          Go to the Bot tab
        </button>
      </section>
    );

  const full = rules.length >= MAX_RULES;
  // The ready-made reminder without what was ruled out: a silent bot gets it as a message alone.
  const preset = (id: string) => allowedPart(doc, hydrationReminder(id));
  const noPreset = cantWhen(doc, "every") ?? preset("").do.map((a) => cantDo(doc, a.kind)).find((why) => why !== null) ?? null;
  const hasPreset = rules.some((r) => JSON.stringify([r.when, r.do]) === JSON.stringify([preset("").when, preset("").do]));
  // Not once the design history's Undo has brought the rule back.
  const back = deleted && allowedPart(doc, deleted.rule);
  const undo = deleted && back?.do.length && deleted.openId === openId && !full && !rules.some((r) => r.id === back.id) ? { rule: back, at: deleted.at } : null;
  return (
    <section>
      <h1>Behavior</h1>
      <p className="lede">Rules your bot follows by itself, such as a reminder every hour on weekdays.</p>
      <p className="note">{INSTALL_COPY}</p>
      {issues
        .filter((i) => i.ruleId === null)
        .map((i) => (
          <p key={i.message} className={i.severity === "error" ? "issue" : "beh-warning"} role={i.severity === "error" ? "alert" : "note"}>
            {i.message}
          </p>
        ))}

      <h2>Rules</h2>
      {rules.length ? (
        <ol className="beh-rules">
          {rules.map((rule, i) => (
            <RuleRow
              key={rule.id}
              doc={doc}
              rule={rule}
              n={i + 1}
              issues={issues.filter((x) => x.ruleId === rule.id)}
              onChange={(next) => update((b) => ({ ...b, rules: b.rules.map((r) => (r.id === rule.id ? next : r)) }))}
              onDelete={() => {
                update((b) => ({ ...b, rules: b.rules.filter((r) => r.id !== rule.id) }));
                setDeleted({ rule, at: i, openId });
              }}
            />
          ))}
        </ol>
      ) : (
        <p className="beh-empty">No rules yet. Start with the hydration reminder, or add your own.</p>
      )}
      {undo && (
        <p className="beh-undo" role="status">
          Rule deleted.{" "}
          <button
            className="linkish"
            autoFocus
            onClick={() => {
              update((b) => (b.rules.some((r) => r.id === undo.rule.id) ? b : { ...b, rules: [...b.rules.slice(0, undo.at), undo.rule, ...b.rules.slice(undo.at)] }));
              setDeleted(null);
            }}
          >
            Undo
          </button>
        </p>
      )}
      <div className="row">
        <button className="primary" disabled={full} onClick={() => add((id) => newRule(doc, id))}>
          Add a rule
        </button>
        <button className="secondary" disabled={full || !!noPreset || hasPreset} onClick={() => add(preset)}>
          {PRESET_NAME}
        </button>
      </div>
      {full ? (
        <p className="small">{MAX_RULES} rules is the most a bot holds. Delete one to add another.</p>
      ) : (
        noPreset && (
          <p className="small">
            {PRESET_NAME}: {noPreset}
          </p>
        )
      )}

      <QuietHours design={openId} value={behavior.quietHours} onChange={(quietHours) => update((b) => ({ ...b, quietHours }))} />
      <ZonePicker value={behavior.timeZone} onChange={(timeZone) => update((b) => ({ ...b, timeZone }))} />
    </section>
  );
}
