/** Writes public/landing/<styleId>.json from the real CAD pipeline. Run: npm run landing:meshes */
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import opencascade from "replicad-opencascadejs";
import { initCad } from "../src/geometry/build";
import { buildLandingMesh } from "../src/landing/buildLandingMesh";
import { NODDING_STYLES } from "../src/geometry/styles";

const require = createRequire(import.meta.url);

async function main() {
  await initCad(opencascade as never, require.resolve("replicad-opencascadejs/wasm"));
  await mkdir("public/landing", { recursive: true });
  for (const s of NODDING_STYLES) {
    const mesh = await buildLandingMesh(s);
    const json = JSON.stringify(mesh);
    await writeFile(`public/landing/${s}.json`, json);
    console.log(`${s}: ${(json.length / 1024 / 1024).toFixed(2)} MB, hash ${mesh.hash.slice(0, 12)}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
