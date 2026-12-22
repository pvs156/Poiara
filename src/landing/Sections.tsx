"use client";
import Link from "next/link";
import { BED_CHECK, costLine, needBed, needTime, solderLine, solderFaq } from "./claims";
import { Example } from "./Example";
import { startHref } from "./links";
import { WaitlistForm } from "./WaitlistForm";

const REPO = "https://github.com/pvs156/Poiara";

export function Sections() {
  const time = needTime();
  return (
    <>
      <Example />

      <section id="makes" className="sec makes">
        <h2>Made with Poiara</h2>
        <div className="honest-card">
          <p>There is no finished build to show yet. Want yours to be one of the first?</p>
          <a href="#kit">Join the kit list</a>
        </div>
      </section>

      <section id="need" className="sec need">
        <h2>What you need</h2>
        <ul>
          <li>A 3D printer. {needBed()}</li>
          <li>The parts on your list. {costLine()}</li>
          <li>A USB-C cable that carries data</li>
          <li>Chrome or Edge on a computer</li>
          <li>{time.print}</li>
          <li>{time.handsOn}</li>
        </ul>
        <p className="note">{solderLine()}</p>
      </section>

      <section id="kit" className="sec kit">
        <h2>Rather not print it yourself?</h2>
        <p>We&apos;re putting together kits: the parts, or the parts and a printed body. Tell us what you&apos;d want.</p>
        <WaitlistForm />
      </section>

      <section id="faq" className="sec faq">
        <h2>Questions</h2>
        <dl>
          <dt>Do I need to know electronics?</dt>
          <dd>You don&apos;t need to start with any. Every wire is colour-coded and the guide shows each one. It&apos;s a preview: there is no finished build behind it yet, so tell us where it loses you.</dd>
          <dt>What printer do I need?</dt>
          <dd>
            An FDM printer that takes PLA or PETG. {needBed()} {BED_CHECK}
          </dd>
          <dt>Is there soldering?</dt>
          <dd>{solderFaq()}</dd>
          <dt>Is it free?</dt>
          <dd>Designing and building your own is free. Kits will cost money when they exist.</dd>
          <dt>Is it open source?</dt>
          <dd>
            Yes, under the MIT licence. <a href={REPO}>See the code on GitHub</a>.
          </dd>
          <dt>Can I make something other than a desk bot?</dt>
          <dd>Desk bots first. More kinds of makes are coming.</dd>
        </dl>
        <Link href={startHref("new")} className="faq-start">
          Start a new project
        </Link>
      </section>

      <footer className="foot">
        <span>Poiara · a small studio for small machines</span>
        <span>
          <a href={REPO}>GitHub</a> · MIT licence · © 2026
        </span>
      </footer>
    </>
  );
}
