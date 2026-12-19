"use client";
import Link from "next/link";
import { costLine, solderLine, solderFaq } from "./claims";
import { WaitlistForm } from "./WaitlistForm";
import { useUi } from "@/ui/state";

const REPO = "https://github.com/pvs156/Poiara";

export function Sections() {
  return (
    <>
      <section id="how" className="sec how">
        <h2>How it works</h2>
        <ol className="steps">
          <li>
            <div className="step-visual tag">a robot that tells the time and nods at me</div>
            <h3>Describe it.</h3>
            <p>Say what it should do, in your own words.</p>
          </li>
          <li>
            <div className="step-visual turn" aria-hidden>
              <span className="cube" />
              <span className="tv" />
            </div>
            <h3>Shape it.</h3>
            <p>Pick a body and make it yours. Every part still fits.</p>
          </li>
          <li>
            <div className="step-visual card">
              <small>STEP 5 OF 13</small>
              <strong>Wire the display</strong>
              <span>Blue wire: SDA → GPIO8</span>
            </div>
            <h3>Build it.</h3>
            <p>Print the pieces, plug in the parts, follow the guide one step at a time.</p>
          </li>
        </ol>
      </section>

      <section id="makes" className="sec makes">
        <h2>Made with Poiara</h2>
        <div className="honest-card">
          <p>The first builds are happening now. Want to be one of them?</p>
          <a href="#kit">Join the kit list</a>
        </div>
      </section>

      <section id="need" className="sec need">
        <h2>What you need</h2>
        <ul>
          <li>A 3D printer with a bed of at least 220 × 220 mm</li>
          <li>The parts on your list. {costLine()}</li>
          <li>A USB-C cable that carries data</li>
          <li>Chrome or Edge on a computer</li>
          <li>An afternoon</li>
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
          <dd>No. Every wire is colour-coded and the guide shows each one. If you can plug in a USB cable, you can follow it.</dd>
          <dt>What printer do I need?</dt>
          <dd>Any FDM printer with a bed of 220 × 220 mm or more. The pieces print in PLA.</dd>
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
        <Link href="/make" className="faq-start" onClick={() => useUi.getState().setStep(0)}>
          Start with a sentence
        </Link>
      </section>

      <footer className="foot">
        <span>Poiara · a small studio for small machines</span>
        <span>
          <a href={REPO}>GitHub</a> · MIT licence · © {new Date().getFullYear()}
        </span>
      </footer>
    </>
  );
}
