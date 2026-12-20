# Deploying Poiara

Poiara runs on Cloudflare's free plan: the site is static files, and one Worker serves them plus the API routes (`/api/map`, `/api/waitlist`, and `/api/bots`, `/api/voice`, `/api/tts` for voice; stored in D1). Every push to `main` tests, builds the firmware and the site, and deploys, once the steps below are done (secrets and the D1 database id). Until then the deploy job skips with a notice.

## One-time setup (the owner does these; they involve your accounts and secrets)

1. Create a free Cloudflare account.
2. Create an API token with the "Edit Cloudflare Workers" template, plus D1 edit.
3. Add GitHub repo secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. Run `npx wrangler secret put ANTHROPIC_API_KEY -c worker/wrangler.jsonc` and paste the key when prompted.
5. In the Anthropic Console, set a monthly spend limit for that key.

Then create the database and point the Worker at it:

```bash
npx wrangler d1 create poiara
```

Copy the `database_id` it prints into `worker/wrangler.jsonc` (replacing `REPLACE_AFTER_wrangler_d1_create`) and commit. The next push to `main` deploys. The site appears at `https://poiara.<your-subdomain>.workers.dev`.

Without the Anthropic key the site still works: `/api/map` uses the built-in keyword rules.

**Voice and spoken reminders** use the Worker's Workers AI binding `AI` (in `worker/wrangler.jsonc`, free daily allowance) for speech to text and text to speech, and the same Anthropic key to read the command (keyword rules without it). Bots sign these requests with their own device key from `/api/bots`. Give the API token **"Workers AI: Read"** as well: the deploy job uses it to make the static "I can't talk right now" clip (`out/voice/cant-talk.wav`) that bots play past their daily limit. Without that permission the deploy still goes ahead and the bot shows the words with a chime instead. The binding sits at the top level of `wrangler.jsonc`: `npm run worker:dev` still starts without a Cloudflare login (Workers AI is remote-only, so voice needs a login locally; everything else runs offline).

## Sign-in (passkeys)

People can sign in with a passkey to keep their designs on every computer. There is no email and no password, and there are no secrets to set.

- Passkeys are tied to the site's host they were made on (`poiara.<your-subdomain>.workers.dev` today).
- Moving to a custom domain means everyone creates a new passkey there. Their designs stay in each browser and upload on their next sign-in.

## Running it locally

```bash
npm run dev          # the app on http://localhost:3123
npm run worker:dev   # the Worker on :8787; the dev server sends /api/* here
```

Run `npm run worker:migrate:local` once to create the local D1 tables. To build the firmware you need arduino-cli: `bash scripts/setup-toolchain.sh`, then `npm run firmware:build`.

To try exactly what Cloudflare runs: `npm run build`, then `E2E_STATIC=1 npx playwright test`.
