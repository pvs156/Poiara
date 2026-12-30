# Deploying Poiara

Poiara runs on Cloudflare's free plan: the site is static files, and one Worker serves them plus the API routes (the chat, accounts, the kit list, voice, and `/api/health`; stored in D1). Every push to `main` tests, builds the firmware and the site, and then waits for your approval to deploy, once steps 1 to 4 below are done. Until then the deploy job skips with a notice.

## One-time setup (the owner does these; they involve your accounts and secrets)

1. Create a free Cloudflare account.
2. Create an API token with the "Edit Cloudflare Workers" template, plus D1 edit and "Workers AI: Read".
3. In GitHub, under Settings, Environments, make an environment called `production`:
   - Under "Required reviewers", add yourself, and leave "Prevent self-review" off.
   - Under "Deployment branches and tags", choose "Selected branches and tags" and add `main`.
   - Add the environment secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Don't add them as repository secrets: any branch's workflow could then read them.
4. Create the database with `npx wrangler d1 create poiara`. Copy the `database_id` it prints into `worker/wrangler.jsonc` (a new copy of the project has `REPLACE_AFTER_wrangler_d1_create` there) and commit.
5. Create an OpenRouter key just for Poiara and **give that key a credit limit that resets daily** ($5 is plenty). This is the only hard stop on what the AI can cost.
6. Run `npx wrangler secret put OPENROUTER_API_KEY -c worker/wrangler.jsonc` and paste the key when prompted.
7. In GitHub, under Settings, Notifications, Actions, keep emails for failed workflows on. That is how you hear that the site is down.

The next push to `main` deploys once you approve it. The site appears at `https://poiara.<your-subdomain>.workers.dev`.

## Approving a release

After the tests pass on `main`, GitHub emails you that a deployment is waiting. Open the run, press "Review deployments", and approve or reject. Runs on `main` go one at a time, so a newer one doesn't start until you have answered the one that waits. Reject it to skip to the newer one.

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
- The deploy check finds the address from the Cloudflare secrets. The hourly check has none: its address is in `.github/workflows/health.yml`, the same as in `src/site.ts`. In your own copy, change both. With a custom domain, set the repository **variable** `SITE_URL` to it, for example `https://poiara.example`, and both checks use that.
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
2. **Fix forward. Don't roll back past the release that added `src/stores/keep.ts`.** The releases before it can't read designs made with today's parts: a visitor's browser would show an empty list, and the next edit would write over their robots for good. Repair `main`, push, and approve the release.
   - Only between releases that both have that file is `npx wrangler rollback -c worker/wrangler.jsonc` safe. It takes the site and the API back together. A project the older one can't open is then kept in the browser until a newer one is back. Fix `main` straight after, because the next release brings it back.
3. **Get lost data back:** `npx wrangler d1 time-travel restore poiara --timestamp=<time> -c worker/wrangler.jsonc`. The free plan goes back 7 days. This replaces the whole database, so everything saved since that time is lost.

**Migrations only add.** They run before the new Worker, and a rollback doesn't undo them, so the release before has to keep working on the changed database. New tables and new columns are fine. Dropping, renaming or rewriting is not. A test checks this.

## The test address: Google sign-in, free places and the test payment

`https://poiara-test.<your-subdomain>.workers.dev` is the same site with one switch on (`BILLING` in `worker/wrangler.test.jsonc`). It has its own database. The live site doesn't have the switch, so it asks nobody for anything.

- Designing is free and needs no account. "Build it" needs one: the first 10 Google accounts get it free for good, and after that it costs $5 once. Both numbers are in `worker/src/access.ts`.
- Only Stripe **test** keys work. With a live key, the site refuses to open a payment.
- `npm run deploy:test` puts the current code there. GitHub never does.

**Google sign-in**

1. At https://console.cloud.google.com create a project called Poiara.
2. Open "Google Auth Platform" and fill in the app name and your email. Choose "External".
3. Under "Clients", create a "Web application". As the authorized redirect URI, give `https://poiara-test.<your-subdomain>.workers.dev/api/auth/google/callback`.
4. Store the two values it shows. Each command asks for the value:
   - `npx wrangler secret put GOOGLE_CLIENT_ID -c worker/wrangler.test.jsonc`
   - `npx wrangler secret put GOOGLE_CLIENT_SECRET -c worker/wrangler.test.jsonc`
5. While the app is in "Testing" at Google, only the people you list under "Audience" can sign in.

**The test payment**

1. Make a free Stripe account and stay in its test mode (a sandbox). No bank details are needed for that.
2. Under "Developers", "API keys", copy the secret key that starts with `sk_test_`: `npx wrangler secret put STRIPE_SECRET_KEY -c worker/wrangler.test.jsonc`
3. Under "Webhooks", add the endpoint `https://poiara-test.<your-subdomain>.workers.dev/api/billing/webhook` with the events `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `charge.refunded`. Then store its signing secret: `npx wrangler secret put STRIPE_WEBHOOK_SECRET -c worker/wrangler.test.jsonc`
4. Pay with the card 4242 4242 4242 4242, any future date and any code.

**Before taking real money:** build one robot from start to finish, change "Free and open source" on the home page, write terms with refunds, look into tax, check the licences of the libraries, and move to your own domain. The code also refuses live keys on purpose. The check for access is in the browser and the code is public, so somebody technical can get around it.

## Sign-in (passkeys)

People can sign in with a passkey to keep their designs on every computer. There is no password, and there are no secrets to set.

- Passkeys are tied to the site's host they were made on (`poiara.<your-subdomain>.workers.dev` today).
- Moving to a custom domain means everyone creates a new passkey there. Their designs stay in each browser and upload on their next sign-in.

## Running it locally

```bash
npm run dev          # the app on http://localhost:3123
npm run worker:dev   # the Worker on :8787; the dev server sends /api/* here
```

Run `npm run worker:migrate:local` once to create the local D1 tables. To build the firmware you need arduino-cli: `bash scripts/setup-toolchain.sh`, then `npm run firmware:build`.

To try exactly what Cloudflare runs: `npm run build`, then `E2E_STATIC=1 npx playwright test`.
