/**
 * Looks at the live site from outside. It only reads, and it never calls the AI model.
 *   node scripts/check-site.ts release <release>   after a deploy: the pages, the API, the firmware, the new release
 *   node scripts/check-site.ts health              every hour: /api/health
 * No imports from the project or its packages, so that a workflow can run it without installing anything.
 */
import { pathToFileURL } from "node:url";

type Env = Record<string, string | undefined>;

/** SITE_URL, else the account's workers.dev address. Null before the owner has set Cloudflare up. */
export async function siteUrl(env: Env, get: typeof fetch = fetch): Promise<string | null> {
  if (env.SITE_URL) return env.SITE_URL.replace(/\/+$/, "");
  if (!env.CLOUDFLARE_ACCOUNT_ID || !env.CLOUDFLARE_API_TOKEN) return null;
  const r = await get(`https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/workers/subdomain`, { headers: { Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}` } });
  const name = r.ok ? ((await r.json()) as { result?: { subdomain?: string } }).result?.subdomain : undefined;
  if (!name) throw new Error(`Cloudflare didn't say where the site is (${r.status}). Set the repository variable SITE_URL to its address.`);
  return `https://poiara.${name}.workers.dev`;
}

type Answer = { status: number; headers: Headers; text: string };
async function read(url: string, get: typeof fetch): Promise<Answer | null> {
  try {
    const r = await get(url, { signal: AbortSignal.timeout(20_000), headers: { "cache-control": "no-cache" } });
    return { status: r.status, headers: r.headers, text: await r.text() };
  } catch {
    return null;
  }
}
const json = (text: string): Record<string, unknown> | null => {
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
};

/** What is wrong with the site, a line each. */
export async function checkRelease(site: string, release: string, get: typeof fetch = fetch): Promise<string[]> {
  const wrong: string[] = [];
  for (const path of ["/", "/make", "/privacy", "/api/me", "/firmware/manifest.json", "/version.json"]) {
    const r = await read(site + path, get);
    const page = !/\.json$|^\/api/.test(path);
    if (!r) wrong.push(`${path}: no answer`);
    else if (r.status !== 200) wrong.push(`${path}: answered ${r.status}`);
    else if (page && !r.text.includes("Poiara")) wrong.push(`${path}: isn't Poiara's page`);
    else if (page && !r.headers.get("content-security-policy")) wrong.push(`${path}: no Content-Security-Policy (out/_headers)`);
    else if (!page && !json(r.text)) wrong.push(`${path}: isn't JSON`);
    else if (path === "/version.json" && json(r.text)!.release !== release) wrong.push(`${path}: is release ${String(json(r.text)!.release)}, not ${release}`);
  }
  return wrong;
}

export async function checkHealth(site: string, get: typeof fetch = fetch): Promise<string[]> {
  const r = await read(`${site}/api/health`, get);
  if (!r) return ["/api/health: no answer"];
  const said = json(r.text);
  if (r.status === 200 && said?.status === "ok") return [];
  return [said?.status === "degraded" ? `/api/health: degraded (${(said.areas as string[]).join(", ")})` : `/api/health: answered ${r.status}`];
}

async function main([what, release]: string[]) {
  const site = await siteUrl(process.env);
  if (!site) return console.log("::notice::Cloudflare secrets not set: there is no site to check yet. See DEPLOY.md.");
  // A new release takes a moment to reach every place, and one lost request is not an outage.
  let wrong: string[] = [];
  for (let i = 0; i < 6; i++) {
    if (i) await new Promise((r) => setTimeout(r, 15_000));
    wrong = what === "release" ? await checkRelease(site, release) : await checkHealth(site);
    if (!wrong.length) return console.log(what === "release" ? `The site answers with release ${release}.` : "The site is well.");
  }
  for (const w of wrong) console.log(`::error::${w}`);
  console.log("What to do: DEPLOY.md, \"When something breaks\".");
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
