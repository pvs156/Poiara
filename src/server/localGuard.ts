const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

const hostOnly = (h: string) => (h.startsWith("[") ? h.slice(0, h.indexOf("]") + 1) : h.split(":")[0]).toLowerCase();

export type GuardResult = { ok: true; body: unknown } | { ok: false; response: Response };

/**
 * Accept only JSON requests made from this machine: a local Host, a local Origin (when sent),
 * a JSON content type and a body no larger than maxBytes. Everything else is refused.
 */
export async function guardLocalJson(request: Request, maxBytes: number): Promise<GuardResult> {
  const deny = (status: number, error: string): GuardResult => ({ ok: false, response: Response.json({ error }, { status }) });
  if (!LOCAL_HOSTS.has(hostOnly(request.headers.get("host") ?? ""))) return deny(403, "local requests only");
  const origin = request.headers.get("origin");
  if (origin) {
    let ok = false;
    try {
      ok = LOCAL_HOSTS.has(hostOnly(new URL(origin).host));
    } catch {}
    if (!ok) return deny(403, "cross-site requests are not allowed");
  }
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return deny(415, "JSON only");
  const text = await request.text();
  if (text.length > maxBytes) return deny(413, "request too large");
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return deny(400, "invalid JSON");
  }
}
