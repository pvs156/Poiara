/** The npm packages whose code the site sends to a browser, with their licences as installed. Read while the site is built. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { OWN_LICENCE } from "./firmware";

/**
 * What the site's own scripts contain, by the source maps of a production build (`productionBrowserSourceMaps`).
 * tests/licences/packages.test.ts fails when src/ imports a package that isn't here.
 */
export const SHIPPED = [
  "@babel/runtime", "@react-three/drei", "@react-three/fiber", "@simplewebauthn/browser", "@swc/helpers", "atob-lite", "base64-js", "buffer",
  "esptool-js", "flatbush", "ieee754", "immediate", "its-fine", "jszip", "lie", "next", "opentype.js", "pako", "react", "react-dom",
  "react-use-measure", "replicad", "replicad-opencascadejs", "scheduler", "suspend-react", "three", "use-sync-external-store", "zod", "zustand",
  // Next's own copies of these.
  "next/dist/compiled/events", "next/dist/compiled/process", "next/dist/compiled/setimmediate", "next/dist/compiled/stream-browserify", "next/dist/compiled/util",
];

export type Licensed = { name: string; version: string; licence: string; text: string };

export function shippedPackages(): Licensed[] {
  return SHIPPED.map((name) => {
    const dir = join(process.cwd(), "node_modules", name);
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { version?: string; license: string; author?: string | { name: string } };
    const file = readdirSync(dir).find((f) => /^licen[cs]e(\.|$)/i.test(f));
    const author = typeof pkg.author === "object" ? pkg.author.name : pkg.author;
    // A package may name the MIT licence and its author without a file: then the text is that licence, with that name.
    if (!file && pkg.license !== "MIT") throw new Error(`${name} has no licence file`);
    const text = file ? readFileSync(join(dir, file), "utf8") : OWN_LICENCE.replace(/^Copyright.*$/m, `Copyright (c) ${author}`);
    return { name: name.replace("next/dist/compiled/", ""), version: pkg.version ?? "", licence: pkg.license.replace(/^\((.*)\)$/, "$1"), text: text.replace(/\r/g, "").trim() };
  });
}
