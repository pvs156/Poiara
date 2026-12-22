"use client";
/** One rule: when, on which days, and what to do. What this bot can't do is off in the lists, with the reason. */
import { describeRule, WEEK_ORDER } from "@/behavior/describe";
import { freshAction, freshWhen } from "@/behavior/preset";
import { DAY_NAMES } from "@/behavior/rules";
import type { BehaviorIssue } from "@/behavior/validate";
import type { ProjectDoc } from "@/model/project";
import type { Action, Rule, When } from "@/model/v1/behavior";
import { RuledOut } from "./RuledOut";
import { actionRuledOut, cantDo, cantWhen, whenRuledOut } from "./exclusions";
import { TimeField } from "./TimeSettings";

const WHENS: Array<{ kind: When["kind"]; label: string }> = [
  { kind: "every", label: "Every so often" },
  { kind: "at", label: "At a time" },
  { kind: "button", label: "The button is pressed" },
  { kind: "reminder", label: "A reminder goes off" },
  { kind: "startup", label: "The bot starts" },
];
type DoId = "message" | "happy" | "chime" | "alarm" | "nod";
const DOS: Array<{ id: DoId; kind: Action["kind"]; label: string }> = [
  { id: "message", kind: "message", label: "Show a message" },
  { id: "happy", kind: "happy", label: "Smile" },
  { id: "chime", kind: "sound", label: "Play a chime" },
  { id: "alarm", kind: "sound", label: "Sound the alarm" },
  { id: "nod", kind: "nod", label: "Nod (Experimental)" },
];
const INTERVALS: Array<[number, string]> = [[15, "15 minutes"], [20, "20 minutes"], [30, "30 minutes"], [45, "45 minutes"], [60, "hour"], [90, "1½ hours"], [120, "2 hours"], [180, "3 hours"], [240, "4 hours"]];
const MAX_ACTIONS = 4;
export const MAX_TEXT = 47;

const doId = (a: Action): DoId => (a.kind === "sound" ? a.sound : a.kind);
const toAction = (id: DoId): Action => (id === "chime" || id === "alarm" ? { kind: "sound", sound: id } : freshAction(id));
/** The reason alone, without the advice after it. */
const reason = (why: string) => why.split(". ")[0].replace(/\.$/, "").replace(/^You asked/, "you asked");
/** Curly quotes, dashes and ellipses, which phones type by themselves, as the plain ones the bot's screen has. */
export const plain = (s: string) =>
  s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...").replace(/\u00a0/g, " ").slice(0, MAX_TEXT);

type Props = { doc: ProjectDoc; rule: Rule; n: number; issues: BehaviorIssue[]; onChange: (r: Rule) => void; onDelete: () => void };

export function RuleRow({ doc, rule, n, issues, onChange, onDelete }: Props) {
  const { when } = rule;
  const broken = issues.some((i) => i.severity === "error");
  const setAction = (i: number, a: Action) => onChange({ ...rule, do: rule.do.map((x, k) => (k === i ? a : x)) });
  const messageNumber = (i: number) => rule.do.slice(0, i + 1).filter((a) => a.kind === "message").length;
  const firstPossible = DOS.find((d) => !cantDo(doc, d.kind) && !rule.do.some((a) => doId(a) === d.id)) ?? DOS.find((d) => !cantDo(doc, d.kind));
  const cannot = [...new Set([...WHENS.map((w) => cantWhen(doc, w.kind)), ...DOS.map((d) => cantDo(doc, d.kind))].filter((x) => x !== null))];
  const ruledOut = [...new Set([...WHENS.flatMap((w) => whenRuledOut(doc, w.kind)), ...DOS.flatMap((d) => actionRuledOut(doc, d.kind))])];

  return (
    <li id={`rule-${rule.id}`} className={`beh-rule${rule.on ? "" : " beh-off"}`}>
      <div className="beh-head">
        <label className="beh-switch">
          <input type="checkbox" aria-label={`Rule ${n} is on`} checked={rule.on} onChange={(e) => onChange({ ...rule, on: e.target.checked })} />
          <strong>Rule {n}</strong>
          <span className={broken ? "beh-state beh-bad" : "beh-state"}>{!rule.on ? "Off" : broken ? "Can't run" : "On"}</span>
        </label>
        <button className="ghost" aria-label={`Delete rule ${n}`} onClick={onDelete}>
          Delete
        </button>
      </div>
      <p className="beh-words">{describeRule(rule)}</p>

      <div className="beh-line">
        <span className="beh-word">When</span>
        <div className="beh-fields">
          <select className="beh-select" aria-label={`Rule ${n}, when`} value={when.kind} onChange={(e) => onChange({ ...rule, when: freshWhen(e.target.value as When["kind"], doc.behavior, when) })}>
            {WHENS.map(({ kind, label }) => {
              const why = cantWhen(doc, kind);
              return (
                <option key={kind} value={kind} disabled={!!why}>
                  {why ? `${label}: ${reason(why)}` : label}
                </option>
              );
            })}
          </select>
          {when.kind === "at" && <TimeField label={`Rule ${n}, time`} value={when.time} onChange={(time) => onChange({ ...rule, when: { ...when, time } })} />}
          {when.kind === "every" && (
            <>
              <select className="beh-select" aria-label={`Rule ${n}, minutes between`} value={when.everyMin} onChange={(e) => onChange({ ...rule, when: { ...when, everyMin: Number(e.target.value) } })}>
                {!INTERVALS.some(([min]) => min === when.everyMin) && <option value={when.everyMin}>every {when.everyMin} minutes</option>}
                {INTERVALS.map(([min, label]) => (
                  <option key={min} value={min}>
                    every {label}
                  </option>
                ))}
              </select>
              <span className="beh-pair">
                from <TimeField label={`Rule ${n}, from`} value={when.from} onChange={(from) => onChange({ ...rule, when: { ...when, from } })} />
              </span>
              <span className="beh-pair">
                to <TimeField label={`Rule ${n}, to`} value={when.to} onChange={(to) => onChange({ ...rule, when: { ...when, to } })} />
              </span>
            </>
          )}
        </div>
      </div>

      {(when.kind === "at" || when.kind === "every") && (
        <div className="beh-line">
          <span className="beh-word">If it is</span>
          <div className="beh-fields" role="group" aria-label={`Days for rule ${n}`}>
            {WEEK_ORDER.map((d) => {
              const on = when.days.includes(d);
              return (
                <button key={d} className={on ? "chip on" : "chip"} aria-label={DAY_NAMES[d]} aria-pressed={on} onClick={() => onChange({ ...rule, when: { ...when, days: on ? when.days.filter((x) => x !== d) : [...when.days, d].sort() } })}>
                  {DAY_NAMES[d].slice(0, 3)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="beh-line">
        <span className="beh-word">Do</span>
        <div className="beh-actions">
          {rule.do.map((a, i) => (
            <div className="beh-fields" key={i}>
              <select className="beh-select" aria-label={`Rule ${n}, action ${i + 1}`} value={doId(a)} onChange={(e) => setAction(i, toAction(e.target.value as DoId))}>
                {DOS.map(({ id, kind, label }) => {
                  const why = cantDo(doc, kind);
                  return (
                    <option key={id} value={id} disabled={!!why}>
                      {why ? `${label}: ${reason(why)}` : label}
                    </option>
                  );
                })}
              </select>
              {a.kind === "message" && (
                <input className="beh-text" type="text" aria-label={`Rule ${n}, message ${messageNumber(i)}`} placeholder="What the screen says" maxLength={MAX_TEXT} value={a.text} onChange={(e) => setAction(i, { kind: "message", text: plain(e.target.value) })} />
              )}
              {rule.do.length > 1 && (
                <button className="ghost" aria-label={`Remove action ${i + 1}`} onClick={() => onChange({ ...rule, do: rule.do.filter((_, k) => k !== i) })}>
                  Remove
                </button>
              )}
            </div>
          ))}
          {rule.do.length < MAX_ACTIONS && firstPossible && (
            <button className="msg-btn" onClick={() => onChange({ ...rule, do: [...rule.do, toAction(firstPossible.id)] })}>
              Add an action
            </button>
          )}
        </div>
      </div>

      {rule.do.some((a) => a.kind === "nod") && <p className="small">Nodding is Experimental: nobody has checked it as a rule on a built bot yet.</p>}
      {issues.map((i) => (
        <p key={i.message} className={i.severity === "error" ? "issue" : "beh-warning"} role="note">
          {i.message}
        </p>
      ))}
      <RuledOut what={ruledOut} />
      {cannot.length > 0 && (
        <details className="beh-cannot">
          <summary>Why are some choices off?</summary>
          <ul>
            {cannot.map((why) => (
              <li key={why}>{why}</li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}
