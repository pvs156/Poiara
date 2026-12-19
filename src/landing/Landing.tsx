"use client";
import Link from "next/link";
import { useUi } from "@/ui/state";

/** Landing page. The hero is filled in by the seam hero (plan Task 6). */
export function Landing() {
  return (
    <main className="landing">
      <section data-hero className="hero">
        <h1>
          Print something
          <br />
          that <em>does</em> something.
        </h1>
        <p>Tell us what it should do. We work out the parts, the wiring and the code. You print it and put it together.</p>
        <Link href="/make" data-cta className="cta" onClick={() => useUi.getState().setStep(0)}>
          Start with a sentence
        </Link>
      </section>
    </main>
  );
}
