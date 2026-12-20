/** Checks shared by the API routes: JSON only, same-site only, small bodies only. */
export type Guarded = { ok: true; body: unknown } | { ok: false; response: Response };

export const json = (data: unknown, status = 200) => Response.json(data, { status });

/** Same-site check. Browsers always send Origin on cross-site writes; a missing one means a same-site tool or curl. */
export function originAllowed(req: Request, allowedOrigins = ""): boolean {
  const origin = req.headers.get("origin");
  const allowed = [new URL(req.url).origin, ...allowedOrigins.split(",").map((o) => o.trim()).filter(Boolean)];
  return !origin || allowed.includes(origin);
}

export async function guardJson(req: Request, maxBytes: number, allowedOrigins = "", method: "POST" | "PUT" = "POST"): Promise<Guarded> {
  if (req.method !== method) return { ok: false, response: json({ error: "method" }, 405) };
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) return { ok: false, response: json({ error: "json only" }, 415) };
  if (!originAllowed(req, allowedOrigins)) return { ok: false, response: json({ error: "forbidden" }, 403) };
  const text = await req.text();
  if (new TextEncoder().encode(text).length > maxBytes) return { ok: false, response: json({ error: "too big" }, 413) };
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, response: json({ error: "bad json" }, 400) };
  }
}

export const clientIp = (req: Request) => req.headers.get("cf-connecting-ip") ?? "unknown";
