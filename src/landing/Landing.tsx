"use client";
import "./landing.css";
import { StoryHero } from "./StoryHero";
import { Sections } from "./Sections";

export function Landing() {
  return (
    <main className="landing">
      <StoryHero />
      <Sections />
    </main>
  );
}
