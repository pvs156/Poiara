import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/landing/Logo";
import firmware from "@/licences/firmware.json";
import { FONTS } from "@/licences/fonts";
import { shippedPackages } from "@/licences/packages";
import { REPO_URL } from "@/site";
import "../plain.css";

export const metadata: Metadata = {
  title: "Licences",
  description: "The open source software and typefaces inside Poiara, with the licence of each.",
  alternates: { canonical: "/licences" },
};

function Entry({ name, licence, url }: { name: string; licence: string; url?: string }) {
  return (
    <li>
      {url ? <a href={url}>{name}</a> : name} <span>{licence}</span>
    </li>
  );
}

/** Made when the site is built, from the packages that are installed. */
export default function Licences() {
  return (
    <div className="plain-page">
      <main className="plain">
        <Link className="plain-logo" href="/" aria-label="Poiara home">
          <Logo hidden />
        </Link>
        <h1>Licences</h1>
        <p>
          Poiara is open source under the MIT licence, and <a href={REPO_URL}>its code is on GitHub</a>. It is built with the work of many others, listed here with their terms.
        </p>
        <p>
          <a href="/licence-texts.txt">Read every licence in full</a>
        </p>
        <h2>In the site</h2>
        <p>The program that shapes the bodies, OpenCascade, comes from the package replicad-opencascadejs. It is loaded as a file of its own.</p>
        <ul>
          {shippedPackages().map((p) => (
            <Entry key={p.name} name={`${p.name} ${p.version}`} licence={p.licence} />
          ))}
        </ul>
        <h2>In the robot’s software</h2>
        <p>These are inside the firmware that Poiara installs. The build pack has the same list, next to the firmware’s source code.</p>
        <ul>
          {firmware.parts.map((p) => (
            <Entry key={p.name} name={`${p.name} ${p.version}`} licence={p.licence} url={p.url} />
          ))}
        </ul>
        <h2>Typefaces</h2>
        <ul>
          {FONTS.map((f) => (
            <Entry key={f.name} name={f.name} licence="OFL-1.1" />
          ))}
        </ul>
      </main>
    </div>
  );
}
