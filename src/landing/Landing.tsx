"use client";
import "./landing.css";
import { SeamHero } from "./SeamHero";
import { Sections } from "./Sections";

export function Landing() {
  return (
    <main className="landing">
      <SeamHero />
      <Sections />
    </main>
  );
}
