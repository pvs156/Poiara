import { execFile } from "node:child_process";
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ProjectDocSchema } from "@/model/project";
import { generateFirmware } from "@/firmware/generate";

export type CompileResult = { status: "ok" | "failed" | "not-compiled"; log: string; reason?: string; binBase64?: string; files?: Record<string, string> };

const FQBN = "esp32:esp32:esp32s3";
const MAX_BODY = 200_000;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
let busy = false;

const hostOnly = (h: string) => (h.startsWith("[") ? h.slice(0, h.indexOf("]") + 1) : h.split(":")[0]).toLowerCase();

function run(cmd: string, args: string[], timeoutMs: number): Promise<{ code: number | string | null; out: string; missing: boolean }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 20 * 1024 * 1024 }, (err, stdout, stderr) => {
      const missing = !!err && (err as NodeJS.ErrnoException).code === "ENOENT";
      resolve({ code: err ? ((err as { code?: number | string }).code ?? 1) : 0, out: `${stdout}\n${stderr}`, missing });
    });
  });
}

/**
 * Compiles firmware for a Poiara project with the local arduino-cli.
 * It never accepts source code: the firmware is regenerated here from the validated project,
 * and only same-machine JSON requests are served (no cross-site or LAN callers).
 */
export async function POST(request: Request) {
  if (!LOCAL_HOSTS.has(hostOnly(request.headers.get("host") ?? ""))) return Response.json({ error: "local requests only" }, { status: 403 });
  const origin = request.headers.get("origin");
  if (origin) {
    let ok = false;
    try {
      ok = LOCAL_HOSTS.has(hostOnly(new URL(origin).host));
    } catch {}
    if (!ok) return Response.json({ error: "cross-site requests are not allowed" }, { status: 403 });
  }
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return Response.json({ error: "JSON only" }, { status: 415 });
  const text = await request.text();
  if (text.length > MAX_BODY) return Response.json({ error: "request too large" }, { status: 413 });
  let body: { project?: unknown; timeZone?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = ProjectDocSchema.safeParse(body.project);
  if (!parsed.success) return Response.json({ error: "project missing or invalid" }, { status: 400 });
  const files = generateFirmware(parsed.data, { timeZone: typeof body.timeZone === "string" ? body.timeZone : undefined });

  const cli = process.env.ARDUINO_CLI ?? "arduino-cli";
  const notReady = (reason: string): Response => Response.json({ status: "not-compiled", log: "", reason, files } satisfies CompileResult);

  // Only a definite answer from the probe counts: a slow or failed probe falls through to the real compile.
  const probe = await run(cli, ["core", "list"], Number(process.env.POIARA_PROBE_TIMEOUT_MS ?? 60_000));
  if (probe.missing) return notReady("arduino-cli is not installed on this computer. Run scripts/setup-toolchain.sh, then compile again.");
  if (probe.code === 0 && !probe.out.includes("esp32:esp32")) return notReady("The ESP32 board support is not installed. Run scripts/setup-toolchain.sh, then compile again.");

  if (busy) return Response.json({ error: "Another compile is running — try again in a minute." }, { status: 429 });
  busy = true;
  const dir = await mkdtemp(path.join(tmpdir(), "poiara-fw-"));
  try {
    await mkdir(path.join(dir, "poiara"), { recursive: true });
    for (const [name, src] of Object.entries(files)) await writeFile(path.join(dir, name), src);
    const out = path.join(dir, "out");
    const r = await run(cli, ["compile", "--fqbn", FQBN, "--output-dir", out, path.join(dir, "poiara")], 300_000);
    if (r.code !== 0) return Response.json({ status: "failed", log: r.out.slice(-20_000), files } satisfies CompileResult);
    const merged = (await readdir(out)).find((f) => f.endsWith(".merged.bin"));
    if (!merged) return Response.json({ status: "failed", log: `${r.out}\nNo merged firmware image was produced.`, files } satisfies CompileResult);
    const bin = await readFile(path.join(out, merged));
    return Response.json({ status: "ok", log: r.out.slice(-6_000), binBase64: bin.toString("base64"), files } satisfies CompileResult);
  } finally {
    busy = false;
    await rm(dir, { recursive: true, force: true });
  }
}
