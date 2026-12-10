# Beta Readiness

This beta release assumes the app is deployed with managed Postgres and the
current Drizzle migrations applied.

## Environment

Required runtime values on Vercel:

- `APP_NAME`
- `APP_URL`
- `PUBLIC_BETA_NOINDEX=true`
- `DATABASE_URL` using the Supabase transaction pooler on port `6543`
- `DIRECT_DATABASE_URL` using the Supabase session pooler on port `5432`
- `CRON_SECRET` (at least 32 random characters) for the scheduled retention job
- `BETTER_AUTH_URL`
- `BETTER_AUTH_SECRET`
- `TRUSTED_ORIGINS`
- `TRUSTED_PROXY_IP_HEADER=x-vercel-forwarded-for` (the Vercel-owned client-IP header)
- `TRUSTED_PROXY_HOPS=1` (fallback X-Forwarded-For proxy depth)
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `QUESTION_GENERATION_ENCRYPTION_KEYS`, a JSON object that maps positive
  numeric versions to base64-encoded 32-byte keys
- `QUESTION_GENERATION_ACTIVE_ENCRYPTION_KEY_VERSION`, a version present in
  that keyring

Optional real-time and Web Push environment values on Vercel:

- `SUPABASE_URL`, `SUPABASE_ANON_KEY` (legacy `anon` key or modern
  `sb_publishable_...` key), and `SUPABASE_SERVICE_ROLE_KEY` (legacy
  `service_role` JWT or modern `sb_secret_...` secret key; `sb_secret_*` keys
  authenticate via `apikey` only, while JWT keys also send `Authorization`)
- Either `SUPABASE_JWT_SECRET` (legacy HS256 JWT secret) or
  `SUPABASE_REALTIME_JWT_PRIVATE_KEY` (EC P-256 PEM or JWK private key) +
  `SUPABASE_REALTIME_JWT_KID` (matching custom `kid` registered under Supabase
  **Project Settings -> JWT Keys**) for Supabase Realtime Private Broadcast
  delivery (when unset, notifications fall back to conditional `ETag` polling).
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` (`mailto:...` or
  `https:...`, generated via `npx web-push generate-vapid-keys --json`) for
  opt-in Web Push notifications (when unset, push registration and delivery
  stay disabled).

Note that `realtime-token` reads server runtime `SUPABASE_URL` and
`SUPABASE_ANON_KEY`, not `VITE_*` client build variables.

`PUBLIC_BETA_NOINDEX=true` keeps beta pages out of search results through
headers and meta tags. Do not add a sitemap route during beta.

## Migrations

Vercel runs migrations through the IPv4-compatible Supabase session pooler
before each build via `npm run deploy:build`. Runtime traffic uses the
transaction pooler, which is intended for autoscaling and serverless workloads.
A failed migration stops the deployment. To run the same step manually:

```bash
DIRECT_DATABASE_URL="postgres://..." npm run db:migrate
```

GitHub Actions validates typechecking, lint, unit/component tests, the
production bundle, and the no-database Playwright smoke suite on pull requests
and pushes to `main`. The workflows run on Node 26 (while package engines
require Node 24.15 or newer), immutable action commit SHAs, least-privilege
tokens, CodeQL, dependency review, and weekly Dependabot updates.

Vercel's Git integration owns deployments so GitHub Actions does not need a
long-lived Vercel token and cannot create a duplicate deployment. A successful
Vercel production deployment triggers a secretless GitHub Actions smoke check
for the public page and `/up` database readiness endpoint. The non-secret
`PRODUCTION_URL` GitHub repository variable must contain the canonical public
origin. Production migrations remain part of `npm run deploy:build` and use the
Supabase session pooler.

Do not expose production database credentials to pull-request workflows or
preview deployments. Configure a separate Supabase branch before enabling
database-backed Vercel previews so preview migrations cannot alter production.

Migration 0016 retires the standalone starter-prompt source. It removes any
obsolete starter-prompt questions and narrows `question_source` to
`public_profile`.

Migration 0018 adds owner question-generation settings and batch tables.
Migration 0021 removes question-level generation provenance so generated items
use the ordinary anonymous-question schema, migration 0022 upgrades the
question-generation defaults and fallback models to `gemini-3.8-flash` and
`gemini-3.6-flash`, and migration 0024 adds `gemini-4-hydrogen` to the
selectable model list and batch check constraint. Apply migrations through
`DIRECT_DATABASE_URL` before deploying application code that can generate
questions.

Migration 0025 adds `"question_received"` to `notification_type` and creates the
guarded `asides_user_notifications_select` policy on `realtime.messages`.
Migration 0026 adds `push_subscriptions` and `notification_preferences` with
row-level security enabled and privileges revoked from `anon` and
`authenticated`.

If production Postgres is hosted outside Supabase (for example Neon) while
Supabase hosts Realtime Broadcast, or if `DIRECT_DATABASE_URL` connects as a
least-privilege migration role without `USAGE` on `realtime`/`auth`, migration
`0025` safely skips `realtime.messages`. In either setup, run the Broadcast
subscriber RLS policy once in the Supabase project's SQL Editor (do not run
`ALTER TABLE realtime.messages ...` because `realtime.messages` already has
RLS enabled and is owned by `supabase_realtime_admin`), and keep Supabase
Realtime enabled under **Project Settings -> Realtime**:

```sql
DO $realtime_rls$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'realtime'
      AND tablename = 'messages'
      AND policyname = 'asides_user_notifications_select'
  ) THEN
    CREATE POLICY "asides_user_notifications_select"
      ON "realtime"."messages"
      FOR SELECT
      TO authenticated
      USING (
        realtime.messages.extension = 'broadcast'
        AND realtime.topic() = ('user:' || (select auth.jwt() ->> 'sub') || ':notifications')
      );
  END IF;
END
$realtime_rls$;
```

For a production rollout:

1. take the normal managed-database backup and confirm restore access;
2. configure and validate the encryption keyring environment values without
   placing them in source control or command history;
3. run `npm run db:migrate` through the session pooler;
4. deploy the application; and
5. connect a dedicated staging Gemini key and complete the smoke matrix below
   before enabling owner testing.

Do not roll application code back after removing question provenance: older
code expects columns that no longer exist. If a rollback is required, restore
application and database state together from the approved backup. Do not add a
compatibility source alias or dual-write path.

## Question Generation Encryption Keys

Generate each key from a trusted administrative shell:

```bash
openssl rand -base64 32
```

Store the result only in the deployment secret manager. A one-key initial
configuration has this shape:

```text
QUESTION_GENERATION_ENCRYPTION_KEYS={"1":"<base64-encoded-32-byte-key>"}
QUESTION_GENERATION_ACTIVE_ENCRYPTION_KEY_VERSION=1
```

To rotate keys, add a new version while retaining every old version, change the
active version, and deploy. Credentials are lazily re-encrypted after a
successful decrypt during normal use. Before removing an old key in a later
deployment, verify that no stored credential references it:

```sql
select gemini_key_version, count(*)
from question_generation_settings
where gemini_key_version is not null
group by gemini_key_version
order by gemini_key_version;
```

If a referenced version is missing or authentication fails, the credential is
unusable and the owner must reconnect; never guess, downgrade, or attempt lossy
recovery.

## Seed

Seed fixtures are deterministic and use only `beta_` IDs, usernames, public IDs,
session IDs, and emails.

```bash
BETA_SEED_CONFIRM=reset-beta-fixtures \
BETA_SEED_SCOPE=preview \
DIRECT_DATABASE_URL="postgres://..." \
npm run beta:seed
```

The seed script refuses `NODE_ENV=production` and `VERCEL_ENV=production`. It
resets only deterministic beta rows, then recreates completed, incomplete,
suspended, and admin users; signed Better Auth sessions; inbox and filtered
questions; a published thread; social rows; reports; and blocks.

## Admin Role Management

Admin roles remain a manual operations task during MVP. Every change requires
an action-specific confirmation; production also requires the explicit
`--allow-production` override. Demotion refuses to remove the last admin.

```bash
npm run admin:promote -- user@example.com --confirm=promote
npm run admin:demote -- user@example.com --confirm=demote

NODE_ENV=production npm run admin:demote -- user@example.com \
  --confirm=demote --allow-production
```

## Smoke Tests

Run foundation smoke without a database:

```bash
npm run test:e2e
```

When `DATABASE_URL` is available, Playwright runs the DB-backed beta smoke loop:
setup, no-JavaScript public ask, inbox, self-asking, publish, public thread,
inline follow-up, like/follow, report creation, admin action, settings, and
mobile profile and inbox checks.

External smoke still needs real service credentials:

- Google OAuth sign-in
- Vercel preview and production routing
- Supabase branch migration on the target deployment
- Live Supabase Realtime notification delivery (`/api/notifications/realtime-token`,
  inbox/notification updates without reload, and multi-tab read sync)
- Opt-in Web Push registration and delivery (`/sw.js`, `/settings/notifications`,
  and background push delivery)
- A dedicated non-production Gemini project and API key

Question-generation staging verification must use a dedicated key injected
through the normal Settings form, never a fixture, shell argument, recording,
or CI variable. For each selectable preference (Auto and every explicit model),
generate one three-question batch in English, Modern Standard Arabic, and
Egyptian Arabic. Verify structured
output, natural directionality, explicit safety behavior, latency, token usage
metadata, and direct inbox insertion. Verify Auto fallback with the injected
fake-provider test; do not wait for or simulate a real provider outage with the
staging key.

After the smoke run:

- inspect application, platform, analytics, and error-tracking output for key
  fragments, topics, interests, bios, prompts, context, generated content, and
  raw provider errors; all must be absent;
- confirm only safe event categories and numeric usage metadata were recorded;
- disconnect Gemini and verify all encrypted credential columns are `NULL`;
- run account deletion cleanup for a disposable owner and verify its settings,
  batches, and credentials are removed while its questions follow the ordinary
  anonymous-question lifecycle and unrelated accounts remain intact; and
- rotate or revoke the disposable staging key according to the Gemini project
  policy.

## Visual QA

The redesign uses `design/prototype` as the source artifact. Recapture prototype
reference screens when the prototype changes:

```bash
npm run prototype:dev -- --host 127.0.0.1 --port 5177
node design/prototype/capture-screenshots.mjs http://127.0.0.1:5177/
```

For real routes, seed beta fixtures and run the Playwright desktop/mobile
projects:

```bash
BETA_SEED_CONFIRM=reset-beta-fixtures \
BETA_SEED_SCOPE=preview \
DIRECT_DATABASE_URL="postgres://..." \
npm run beta:seed

npm run test:e2e
```

Completed-profile app checks should start from `/feed`. Desktop and mobile runs
must report zero horizontal overflow and no console, page, or server errors.

## Cleanup Notes

Vercel runs `/api/cron/cleanup` daily at 03:00 UTC. The route requires the
`Authorization: Bearer $CRON_SECRET` header and uses `DIRECT_DATABASE_URL` (or
the runtime database URL as a fallback). It anonymizes expired deletion
requests, deletes expired notifications and stale rate-limit counters, and
scrubs expired question safety metadata. Configure the same `CRON_SECRET` in
the Vercel project before enabling the beta; a missing secret causes production
startup validation to fail.

The production app is organized around feature slices:

- Route modules live in `routes/`.
- Feature-local UI lives in `components/`.
- Read helpers live in `queries/`.
- Server mutations and domain workflows live in `services/`.
- Shared DTO exports live in `types/`.
- Zod schemas live in `validations/`.

Shared production UI now lives in `app/components/layout`,
`app/components/shared`, and primitive-specific folders under
`app/components/ui`.

Signed-in app routes are top-level product URLs such as `/feed`, `/inbox`,
`/notifications`, and `/settings/profile`.

`design/prototype` remains the visual source artifact for the redesign. Its
local prototype components are not production route code.

Cleanup verification should include:

- Static reachability checks for removed files and old route names.
- `npm run typecheck`.
- `npm run lint`.
- `npm run test`.
- `npm run build`.
- `npm run test:e2e` when `DATABASE_URL` is available for DB-backed smoke coverage.
