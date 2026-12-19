import { execFile } from "node:child_process";
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export type CompileResult = { status: "ok" | "failed" | "not-compiled"; log: string; reason?: string; binBase64?: string };

const FQBN = "esp32:esp32:esp32s3";
const SAFE = /^poiara\/[a-z0-9_]+\.(ino|h)$/;

function run(cmd: string, args: string[], timeoutMs: number): Promise<{ code: number | null; out: string; missing: boolean }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 20 * 1024 * 1024 }, (err, stdout, stderr) => {
      const missing = !!err && (err as NodeJS.ErrnoException).code === "ENOENT";
      resolve({ code: err ? ((err as { code?: number }).code ?? 1) : 0, out: `${stdout}\n${stderr}`, missing });
    });
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { files?: Record<string, unknown> } | null;
  const files = body?.files;
  if (!files || typeof files !== "object") return Response.json({ error: "files missing" }, { status: 400 });
  for (const [name, src] of Object.entries(files))
    if (!SAFE.test(name) || typeof src !== "string" || src.length > 200_000) return Response.json({ error: `bad file ${name}` }, { status: 400 });

  const cli = process.env.ARDUINO_CLI ?? "arduino-cli";
  const notReady = (reason: string): Response =>
    Response.json({ status: "not-compiled", log: "", reason } satisfies CompileResult);

  // Only a definite answer from the probe counts: a slow or failed probe falls through to the real compile.
  const probe = await run(cli, ["core", "list"], Number(process.env.POIARA_PROBE_TIMEOUT_MS ?? 60_000));
  if (probe.missing) return notReady("arduino-cli is not installed on this computer. Run scripts/setup-toolchain.sh, then compile again.");
  if (probe.code === 0 && !probe.out.includes("esp32:esp32")) return notReady("The ESP32 board support is not installed. Run scripts/setup-toolchain.sh, then compile again.");

  const dir = await mkdtemp(path.join(tmpdir(), "poiara-fw-"));
  try {
    await mkdir(path.join(dir, "poiara"), { recursive: true });
    for (const [name, src] of Object.entries(files)) await writeFile(path.join(dir, name), src as string);
    const out = path.join(dir, "out");
    const r = await run(cli, ["compile", "--fqbn", FQBN, "--output-dir", out, path.join(dir, "poiara")], 300_000);
    if (r.code !== 0) return Response.json({ status: "failed", log: r.out.slice(-20_000) } satisfies CompileResult);
    const merged = (await readdir(out)).find((f) => f.endsWith(".merged.bin"));
    if (!merged) return Response.json({ status: "failed", log: `${r.out}\nNo merged firmware image was produced.` } satisfies CompileResult);
    const bin = await readFile(path.join(out, merged));
    return Response.json({ status: "ok", log: r.out.slice(-6_000), binBase64: bin.toString("base64") } satisfies CompileResult);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
