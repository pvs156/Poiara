/** The licences that travel with the firmware. Pure. The texts are long, so they are loaded only when a download is made. */

/** Poiara's own: the same words as LICENSE at the top of the repository. */
export const OWN_LICENCE = `MIT License

Copyright (c) 2026 The Poiara authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

/** firmware/LICENSES.txt in the build pack, as bytes: JSZip garbles a promised string that isn't plain ASCII. firmware.json is written by scripts/build-firmware-licences.ts. */
export async function firmwareLicences(): Promise<Uint8Array> {
  const { parts, texts } = (await import("./firmware.json")).default;
  const rule = "=".repeat(72);
  return new TextEncoder().encode(`Licences of Poiara's firmware

The files in this folder were made from Poiara's own code, which is in the source folder, and from
the libraries listed below at these versions.

${rule}
Poiara
${rule}

${OWN_LICENCE}

${rule}
Libraries
${rule}

${parts.map((p) => [`${p.name} ${p.version}`, `Licence: ${p.licence}`, p.url, ...(p.note ? [p.note] : []), `Full text below: ${p.texts.join(", ")}`].join("\n")).join("\n\n")}

${Object.entries(texts).map(([name, text]) => `${rule}\n${name}\n${rule}\n\n${text}`).join("\n\n")}
`);
}
