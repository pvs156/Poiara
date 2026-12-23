import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/landing/Logo";
import "./plain.css";

export const metadata: Metadata = { title: "Page not found", description: "There is no page at this address." };

/** Every address that isn't a page. In the landing page's room, with the logo's face asleep. */
export default function NotFound() {
  return (
    <main className="lost">
      <Link className="lost-logo" href="/" aria-label="Poiara home">
        <Logo hidden />
      </Link>
      <h1>Nothing here.</h1>
      <svg className="lost-face" viewBox="82 0 100 100" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="10">
        <path strokeWidth="22" d="M123 11h18c22 0 30 8 30 30v18c0 22-8 30-30 30h-18c-22 0-30-8-30-30V41c0-22 8-30 30-30z" />
        <path strokeWidth="7" d="M114 51q5 5 10 0M140 51q5 5 10 0" />
      </svg>
      <div className="lost-way">
        <p>There is no page at this address.</p>
        <Link className="lost-btn" href="/">
          Back to the start
        </Link>
      </div>
    </main>
  );
}
