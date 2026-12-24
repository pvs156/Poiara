# Deploying Poiara

Poiara runs on Cloudflare's free plan: the site is static files, and one Worker serves them plus the API routes (the chat, accounts, the kit list, voice, and `/api/health`; stored in D1). Every push to `main` tests, builds the firmware and the site, and deploys, once steps 1 to 4 below are done. Until then the deploy job skips with a notice.

## One-time setup (the owner does these; they involve your accounts and secrets)

1. Create a free Cloudflare account.
2. Create an API token with the "Edit Cloudflare Workers" template, plus D1 edit and "Workers AI: Read".
3. Add GitHub repo secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. Create the database with `npx wrangler d1 create poiara`. Copy the `database_id` it prints into `worker/wrangler.jsonc` (a new copy of the project has `REPLACE_AFTER_wrangler_d1_create` there) and commit.
5. Create an OpenRouter key just for Poiara and **give that key a credit limit that resets daily** ($5 is plenty). This is the only hard stop on what the AI can cost.
6. Run `npx wrangler secret put OPENROUTER_API_KEY -c worker/wrangler.jsonc` and paste the key when prompted.
7. In GitHub, under Settings, Notifications, Actions, keep emails for failed workflows on. That is how you hear that the site is down.

The next push to `main` deploys. The site appears at `https://poiara.<your-subdomain>.workers.dev`.

## The AI model

The chat uses DeepSeek V4.1 Flash through OpenRouter. The price ceiling and the "no thinking" setting in `src/ai/openrouter.ts` belong to that model only.

- **Without a key** the site still works: built-in keyword rules answer. `/api/health` treats that as normal.
- **Another OpenRouter model:** `npx wrangler secret put AI_MODEL -c worker/wrangler.jsonc`. It runs without the price ceiling, so look up its price first.
- **Claude instead:** used only when there is no `OPENROUTER_API_KEY`. `npx wrangler secret put ANTHROPIC_API_KEY -c worker/wrangler.jsonc`. It costs many times more. Set a monthly spend limit in the Anthropic Console first.
- **Whichever you change to,** `/privacy` (`src/app/privacy/page.tsx`) names the model and the companies. Change it in the same release.

## Voice and spoken reminders

They use the Worker's Workers AI binding `AI` inside Cloudflare's free day, and the chat's model to read the command. Bots sign their requests with their own key from `/api/bots`.

- The Worker stops making speech at a number of characters a day (`worker/src/speech.ts`), so the free day is not overrun. The bot then says that today's limit is used up.
- The deploy job makes the "I can't talk right now" clip (`out/voice/cant-talk.wav`) with the token's "Workers AI: Read". Without that permission the deploy still goes ahead, and the bot shows the words with a chime instead.
- `npm run worker:dev` starts without a Cloudflare login. Workers AI only runs at Cloudflare, so voice needs one.

## Is it well?

- **After each deploy** the workflow opens the pages, the API and the firmware list on the live site, and checks that the new release is what people get.
- **Every hour** the workflow "Is the site well" reads `/api/health`. It fails, and GitHub emails you, when the answer is `degraded` or there is none.
- Both find the address from the Cloudflare secrets. With a custom domain, set the repository **variable** `SITE_URL` to it, for example `https://poiara.example`.
- GitHub pauses hourly workflows after 60 days without a change to the repository, and emails you first. Press "Enable workflow" to go on.

`/api/health` says which area is bad:

| Area | What it means | What to do |
|---|---|---|
| `model` | The AI model failed three times in a row. The chat falls back to the keyword rules. | Check the key, its credit and its daily limit at OpenRouter. |
| `limit` | The site's own daily AI limit is used up. | It opens again by itself. If real people used it, raise `CHAT_DAILY_CAP` (`worker/src/chat.ts`) or `MAP_DAILY_CAP` (`worker/src/map.ts`). |
| `voice` | Speech to text or text to speech failed three times in a row. | Look at Workers AI in the Cloudflare dashboard. |
| `database` | D1 doesn't answer, or doesn't take writes. | Look at D1 in the Cloudflare dashboard. The free plan has a daily write limit. |

## When something breaks

1. **Look at the failures:** Cloudflare dashboard, Workers, `poiara`, Logs. Each is one line with `"event":"failure"`, the area, the route and the reason, and never what somebody typed.
2. **Fix forward. Don't roll back past the release that added `src/stores/keep.ts`.** The releases before it can't read designs made with today's parts: a visitor's browser would show an empty list, and the next edit would write over their robots for good. Repair `main` and push, which deploys it.
   - Only between releases that both have that file is `npx wrangler rollback -c worker/wrangler.jsonc` safe. It takes the site and the API back together. A project the older one can't open is then kept in the browser until a newer one is back. Fix `main` straight after, because the next push deploys it.
3. **Get lost data back:** `npx wrangler d1 time-travel restore poiara --timestamp=<time> -c worker/wrangler.jsonc`. The free plan goes back 7 days. This replaces the whole database, so everything saved since that time is lost.

**Migrations only add.** They run before the new Worker, and a rollback doesn't undo them, so the release before has to keep working on the changed database. New tables and new columns are fine. Dropping, renaming or rewriting is not. A test checks this.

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
