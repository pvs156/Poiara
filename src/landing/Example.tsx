"use client";
import Link from "next/link";
import { useMemo } from "react";
import { firstMoment, hour12, messageOf, sayRule, sayWhen } from "@/behavior/say";
import { EXCLUSIONS } from "@/derive/resolve";
import { suggestName } from "@/model/suggestName";
import { EXAMPLE_ID, EXAMPLE_SENTENCE, exampleProject } from "@/templates/example";
import { HANDS_ON } from "./claims";
import { bedText, EXAMPLE_FIGURES, printText } from "./figures";
import { startHref } from "./links";

/** One sentence and what comes out of it, read from the project the button starts. */
export function Example() {
  const doc = useMemo(() => exampleProject(), []);
  const rule = doc.behavior!.rules[0];
  const first = firstMoment(rule.when)!;
  const silent = !doc.parts.some((p) => EXCLUSIONS.sound.parts.includes(p.partId));
  return (
    <section id="example" className="sec example">
      <h2>One sentence, one bot</h2>
      <div className="example-body">
        <div>
          <span className="example-tag">Preview</span>
          <blockquote>{EXAMPLE_SENTENCE}</blockquote>
          <dl>
            <div>
              <dt>It shows</dt>
              <dd>
                {sayRule(rule)} {sayWhen(rule.when)}
              </dd>
            </div>
            {silent && (
              <div>
                <dt>Sound</dt>
                <dd>None. No buzzer and no speaker on its parts list.</dd>
              </div>
            )}
            <div>
              <dt>Printer bed</dt>
              <dd>At least {bedText(EXAMPLE_FIGURES)}</dd>
            </div>
            <div>
              <dt>Print time</dt>
              <dd>{printText(EXAMPLE_FIGURES)}, an estimate, not sliced</dd>
            </div>
            <div>
              <dt>Hands-on time</dt>
              <dd>{HANDS_ON}</dd>
            </div>
          </dl>
          <p className="note">Nobody has built this one yet. In the app you can change the message and the time, and play {first.text} on a simulated screen.</p>
          <Link href={startHref(EXAMPLE_ID)} className="example-start">
            Start this {suggestName(doc)}
          </Link>
        </div>
        <div className="example-screen" aria-hidden>
          <span>{hour12(first.time)}</span>
          <strong>{messageOf(rule)}</strong>
        </div>
      </div>
    </section>
  );
}
