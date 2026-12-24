"use client";
/** The landing page: describe a bot, watch it get drawn and printed, then follow it from idea to alive. */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import "@/release/noEval";
import "./landing.css";
import { needBed, needTime, solderFaq } from "./claims";
import { mountLanding } from "./controller";
import { GALLERY, OPENING } from "./gallery";
import { Logo } from "./Logo";
import { readSentence } from "./reader";
import { ResumeLink } from "./ResumeLink";
import { TONES } from "./tones";
import { WaitlistForm } from "./WaitlistForm";
import { REPO_URL } from "@/site";

const SECTIONS: [string, string][] = [["#life", "How it works"], ["#day", "Try it"], ["#build", "Build guide"], ["#ask", "Questions"]];
const PATH = ["Idea", "Sketch", "Body", "Alive"];

function Tiles() {
  return GALLERY.map((g, i) => {
    const tone = TONES[readSentence(g.say).bot.plastic];
    return (
      <button key={g.name} className="lp-tile" data-i={i} style={{ background: tone.wall, color: tone.ink }}>
        <span className="lp-shots" aria-hidden="true" />
        <p>{g.say}</p>
      </button>
    );
  });
}

function Questions() {
  const time = needTime();
  return (
    <div>
      <details open>
        <summary>What do I need?</summary>
        <p>A 3D printer, a USB-C data cable, and a computer with Chrome or Edge to install the software. {time.print} {time.handsOn}</p>
      </details>
      <details>
        <summary>Will it fit my printer?</summary>
        <p>{needBed()} Pick your printer in the builder and Poiara measures every piece against it. The sizes come from the makers’ published ones: we haven’t test-printed on each printer.</p>
      </details>
      <details>
        <summary>Do I have to solder?</summary>
        <p>{solderFaq()}</p>
      </details>
      <details>
        <summary>Has anyone built one yet?</summary>
        <p>Not yet. Poiara checks the power and every wire in software, but nobody has finished a robot from these exact parts. Measure yours before you print.</p>
      </details>
      <details>
        <summary>What does Poiara cost?</summary>
        <p>Designing and building your own is free. It’s open source under the MIT licence. You pay for the parts and the plastic.</p>
      </details>
    </div>
  );
}

export function Landing() {
  const root = useRef<HTMLElement>(null);
  const router = useRouter();
  useEffect(() => mountLanding(root.current!, (href) => router.push(href)), [router]);

  return (
    <main className="landing typing" data-scene="make" ref={root}>
      <h1 className="lp-big">Idea to alive.</h1>
      <div className="lp-clock" aria-hidden="true" />
      <canvas className="lp-stage" role="img" aria-label="Your robot in 3D" />
      {/* Shown where the browser has no 3D. */}
      <img className="lp-still" src="/landing/still.webp" alt="" loading="lazy" />
      <div className="lp-hold" aria-hidden="true" />
      <svg className="lp-thread" aria-hidden="true">
        <path />
        <circle r="6" />
      </svg>

      <header>
        <span className="lp-logo">
          <Logo />
        </span>
        <nav aria-label="On this page">
          {SECTIONS.map(([href, name]) => (
            <a key={href} href={href}>
              {name}
            </a>
          ))}
        </nav>
        <ResumeLink />
      </header>

      <section id="make">
        <div className="lp-side">
          <p>Describe a robot. Poiara designs its body, plans its wiring and prepares its software.</p>
          <ol className="lp-path" aria-label="Where your idea is">
            {PATH.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ol>
        </div>
        <div className="lp-dock">
          <div className="lp-line" data-opening={OPENING}>
            <span className="lp-mirror" aria-hidden="true" />
            <textarea aria-label="Describe what you want to build" spellCheck={false} maxLength={200} rows={1} placeholder="Describe what you want to build" />
          </div>
          <button className="lp-btn" id="go">
            Bring it to life
          </button>
        </div>
        <div className="lp-under">
          <p className="lp-tip" role="status" />
        </div>
      </section>

      <section id="why" className="lp-solid">
        <h2>
          You know what you want.
          <br />
          Not how to build it.
        </h2>
        <p>Poiara is the part in between. It turns your description into a body for your 3D printer or a print service, a wiring plan to follow and software to install.</p>
      </section>

      <section id="life">
        <div className="lp-pin">
          <nav className="lp-steps lp-beats" aria-label="From idea to alive" />
          <div className="lp-beat" aria-live="polite" />
        </div>
      </section>

      <section id="day">
        <div className="lp-pin">
          <div className="lp-foot">
            <div>
              <p>Test it on screen before you build it.</p>
              <h2 aria-live="polite" />
            </div>
            <button className="lp-btn lp-off lp-pill" />
          </div>
        </div>
      </section>

      <section id="build">
        <nav className="lp-steps" aria-label="Build steps" />
        <div className="lp-panel" />
      </section>

      <section id="more" className="lp-solid" aria-labelledby="more-title">
        <h2 id="more-title">One platform. Six robots.</h2>
        <Tiles />
      </section>

      <section id="ask" className="lp-solid">
        <h2>Before you start.</h2>
        <Questions />
      </section>

      <section id="kit" className="lp-solid">
        <div>
          <h2>Rather not print it yourself?</h2>
          <p>We’re putting together kits: the parts, or the parts and a printed body. Tell us what you’d want.</p>
        </div>
        <WaitlistForm />
      </section>

      <section className="lp-end lp-solid">
        <h2>
          What will
          <br />
          you build?
        </h2>
        <button className="lp-btn" data-top>
          Start with an idea
        </button>
        <footer>
          <span>Free and open source. MIT licence.</span>
          {SECTIONS.map(([href, name]) => (
            <a key={href} href={href}>
              {name}
            </a>
          ))}
          <Link href="/privacy">Privacy and terms</Link>
          <a href="/licences">Licences</a>
          <a href={REPO_URL}>GitHub</a>
        </footer>
        <div className="lp-logo">
          <Logo hidden />
        </div>
      </section>

      <dialog id="plan" aria-label="Every part and wire" />
    </main>
  );
}
