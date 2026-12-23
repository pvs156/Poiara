import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/landing/Logo";
import { OWN_LICENCE } from "@/licences/firmware";
import firmware from "@/licences/firmware.json";
import { FONTS, OFL } from "@/licences/fonts";
import { shippedPackages } from "@/licences/packages";
import { REPO_URL } from "@/site";
import "../plain.css";

export const metadata: Metadata = {
  title: "Licences",
  description: "The open source software and typefaces inside Poiara, with the licence of each.",
  alternates: { canonical: "/licences" },
};

function Entry({ name, licence, children }: { name: string; licence: string; children: React.ReactNode }) {
  return (
    <details>
      <summary>
        {name} <span>{licence}</span>
      </summary>
      {children}
    </details>
  );
}

/** Made when the site is built, from the packages that are installed. */
export default function Licences() {
  const texts: Record<string, string> = firmware.texts;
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
        <Entry name="Poiara" licence="MIT">
          <pre>{OWN_LICENCE}</pre>
        </Entry>
        <h2>In the site</h2>
        <p>The program that shapes the bodies, OpenCascade, comes from the package replicad-opencascadejs. It is loaded as a file of its own.</p>
        {shippedPackages().map((p) => (
          <Entry key={p.name} name={`${p.name} ${p.version}`} licence={p.licence}>
            <pre>{p.text}</pre>
          </Entry>
        ))}
        <h2>In the robot’s software</h2>
        <p>These are inside the firmware that Poiara installs. The build pack has the same list, next to the firmware’s source code.</p>
        {firmware.parts.map((p) => (
          <Entry key={p.name} name={`${p.name} ${p.version}`} licence={p.licence}>
            <p>
              <a href={p.url}>{p.url}</a>
            </p>
            {p.note && <p>{p.note}</p>}
            {p.texts.map((t) => (
              <pre key={t}>{texts[t]}</pre>
            ))}
          </Entry>
        ))}
        <h2>Typefaces</h2>
        {FONTS.map((f) => (
          <Entry key={f.name} name={f.name} licence="OFL-1.1">
            <pre>{`${f.copyright}\n\n${OFL}`}</pre>
          </Entry>
        ))}
      </main>
    </div>
  );
}
