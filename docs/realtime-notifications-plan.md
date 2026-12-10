# Real-Time Notifications — Research, Architecture Plan & Validation

Status: Proposed & Validated (V1 + V1.5 Lean Spec)  
Target Stack: React Router 8 + Node.js + Postgres/Drizzle + Better Auth + Vercel Hobby + Supabase Free Plan (Zero Cost / No Credit Card)

---

## 1. Executive Summary & Codebase Gaps Found

Today Asides already persists five notification types in [`app/db/schema/answers.ts`](file:///home/mahmoud-ahmed/Projects/Asides/app/db/schema/answers.ts#L37-L43) (`question_answered`, `follow_up_asked`, `follow_up_answered`, `answer_liked`, `profile_followed`) and updates the floating-pill indicator by polling [`/api/notifications/unread-count`](file:///home/mahmoud-ahmed/Projects/Asides/app/features/notifications/routes/unread-count.route.ts#L17-L58) every **60 seconds** from [`app-shell-navigation-host.tsx`](file:///home/mahmoud-ahmed/Projects/Asides/app/components/layout/app-shell/app-shell-navigation-host.tsx#L20-L175).

Auditing the codebase revealed three concrete gaps:

1. **Top-level questions never create notifications:** [`specification.md`](file:///home/mahmoud-ahmed/Projects/Asides/docs/specification.md#L588-L596) lists *"1. New question received."* as the #1 notification priority, yet `question_received` does not exist in `notificationTypeValues`, and [`submitPublicQuestion`](file:///home/mahmoud-ahmed/Projects/Asides/app/features/profiles/services/ask-question.service.server.ts#L280-L292) inserts into `questions` without inserting into `notifications`.
2. **Up to 60s delay and stale open views:** Open `/notifications` and `/inbox` lists never refresh automatically when new items arrive, multiple tabs drift until the next 60s poll, and closed browser tabs receive nothing.
3. **Hidden route/DB landmines to handle up front:**
   - [`inbox.route.tsx`](file:///home/mahmoud-ahmed/Projects/Asides/app/features/inbox/routes/inbox.route.tsx#L120-L125) and [`filtered.route.tsx`](file:///home/mahmoud-ahmed/Projects/Asides/app/features/inbox/routes/filtered.route.tsx#L94-L99) return `false` in `shouldRevalidate` when `currentUrl` matches `nextUrl`, which silently blocks `useRevalidator().revalidate()`.
   - [`authUsers.id`](file:///home/mahmoud-ahmed/Projects/Asides/app/db/schema/auth.ts#L18) is `text` (Better Auth string IDs, not necessarily UUIDs), so any Supabase RLS check calling `auth.uid()` (`uuid`) would fail at runtime.
   - [`verify-question-generation-migration.mjs`](file:///home/mahmoud-ahmed/Projects/Asides/scripts/verify-question-generation-migration.mjs#L115-L136) runs pending migrations from `0018+` inside **one** PostgreSQL transaction (`BEGIN ... COMMIT`), so adding an enum value and referencing that literal in a partial index in the same transaction would fail with PostgreSQL `55P04`.

### Recommended Lean Architecture (Zero New Paid Services, Zero Credit Card)

- **Phase 1 (Core + In-App Real Time):**
  1. Add `question_received` notifications (with self-ask suppression, anonymity protection, muted-filter silence, and silent asker-regret cleanup).
  2. Push real-time wake-up signals over **Supabase Realtime Private Broadcast** (already in Asides' Supabase Free account: **200 concurrent connections**, **2M messages/month**, **$0, no card**), authenticated via short-lived custom JWTs (`setAuth`) + `realtime.messages` RLS using `(select auth.jwt() ->> 'sub')`.
  3. Sync across tabs with the browser **`BroadcastChannel` API** (`0` server cost), update `/notifications` & `/inbox` in place, show a quiet optional Sonner toast, and automatically fall back to the existing **`ETag`/`304` conditional polling** if WebSockets are blocked.
- **Phase 2 (Off-Tab / Lock-Screen Alerts):**
  - Add opt-in **Web Push API (VAPID + Declarative Web Push format)** using standard Node `web-push` inside Vercel's Node.js serverless runtime via `@vercel/functions`' `waitUntil()`. Delivers alerts even when all tabs are closed on desktop/Android and iOS 16.4+ Home Screen PWAs at **$0 forever**.
- **Optional V2 (Power-User Extra, Not V1):**
  - Outbound creator webhooks (Discord / `ntfy.sh` / Slack / signed custom HTTPS) for creators who want mobile push without installing a PWA.

---

## 2. Options Research & Trade-Off Comparison

Every option below was evaluated strictly against Asides' actual deployment (**Vercel Hobby Fluid Compute + Supabase Free + Better Auth + `postgres:17` local/CI**) and free/student-only rules (no credit card).

### 2.1 In-App Real-Time Transport Options

| Option | Free / Student Quota & Card? | Fit with Vercel Hobby + Supabase Free | Latency | Risks / Overengineering Assessment | Verdict |
|---|---|---|---|---|---|
| **Supabase Realtime — Private Broadcast** (`POST /realtime/v1/api/broadcast` + `@supabase/realtime-js`) | **$0, no card.** Free plan: **200** concurrent peak connections, **2M** messages/month, **100** msg/sec, 256 KB max payload. | **Native fit.** Mutations make a fast REST `POST` via `waitUntil()`; WebSockets terminate on Supabase, burning **0** Vercel GB-hours or Active CPU. | ~50–200 ms | Low. Lazy-loaded (~20–25 KB gz) **only** for signed-in app-shell users (**0 KB** on public profiles/threads). Disconnects hidden tabs via `visibilitychange` so 200 concurrent slots stretch to 1,000+ DAU. | **Winner (Phase 1)** |
| **Supabase Realtime — Postgres Changes** (`postgres_changes`) | Same Supabase Free quota (1 MB WAL payload limit). | Weak with Better Auth + [`0017_supabase_security.sql`](file:///home/mahmoud-ahmed/Projects/Asides/drizzle/0017_supabase_security.sql) (all tables revoke `anon`/`authenticated` and enable RLS). | ~100–400 ms | Supabase explicitly recommends Broadcast over Postgres Changes: Postgres Changes parses WAL single-threaded and checks table RLS per subscriber. Exposing `notifications` to `authenticated` breaks Asides' server-only DB posture. | **Rejected** |
| **Server-Sent Events (SSE) on Vercel Hobby** (`/api/notifications/stream`) | **$0**, built-in HTTP. | **Hostile to Vercel Hobby quotas.** Hobby Fluid Compute caps duration at **300s** (forced `504` reconnect loop) and fixes function memory at **2 GB** with a **360 GB-hours/month** hard cap (`503 DEPLOYMENT_PAUSED` on overage). | ~50–200 ms | **Fails 3 ways:** (1) Idle open SSE streams keep Provisioned Memory ticking for the entire stream lifetime (a few users keeping tabs open exhausts 360 GB-hours); (2) serverless instances don't share memory; (3) Postgres `LISTEN/NOTIFY` **fails on Supavisor port `6543` transaction pooler** and exhausts Supabase's **60** direct/session connections (`5432`). | **Rejected for Prod** *(valid only as local-dev fallback)* |
| **SSE + Upstash Redis Pub/Sub** (`@upstash/realtime`) | **$0, no card.** Upstash Free: **500k commands/month**, 250 MB, 10 GB transfer. | Partial. Fluid Compute + Upstash solves cross-instance pub/sub and 300s reconnects, **but still holds SSE streams open on Vercel**. | ~100–300 ms | Double quota ceiling: burns Vercel's **360 GB-hours** Provisioned Memory on open streams *and* burns Upstash's **500k commands/mo** on 60s keep-alives (`PUBLISH`) + 300s reconnects (`XRANGE`/`SUBSCRIBE`). Unnecessary extra vendor when Supabase Realtime is already paid for ($0). | **Runner-Up (Only if leaving Supabase)** |
| **Ably Free / Pusher Sandbox / Cloudflare Workers + Durable Objects** | **$0, no card.** Ably: 500 conn, 3M msgs/mo; Pusher: 200 conn, 100k msgs/day; CF Workers+DO Free: 100k req/day, 13k GB-s/day. | Good — offloads WebSockets from Vercel identically to Supabase Realtime. | ~50–150 ms | Adds another vendor, dashboard, secret pair, and privacy subprocessor while offering the same ~200–500 conn range. Worth keeping a 1-method `RealtimePublisher` abstraction so Ably/Pusher is a 1-file swap if >200 concurrent users is hit. | **Clean Future Escape Hatch** |
| **Dedicated WebSocket Server** (Render Free, GitHub Student Pack: Azure $100 / Heroku $312 / DO $100) | Time-limited student credits (12–24 mo) or Render 15-min idle sleep. | Requires a second always-on service, cookie/token bridging, and separate deploys. | <50 ms | Classic overengineering for a 20–50 user creator beta; expires or sleeps. | **Rejected** |
| **Conditional Polling (`ETag` `304`) + `BroadcastChannel`** | **$0**, already implemented ([`unread-count.route.ts`](file:///home/mahmoud-ahmed/Projects/Asides/app/features/notifications/routes/unread-count.route.ts)). | 100% compatible everywhere (including strict WebViews). | 5–60 s (not real time) | Fast polling (e.g., 3s) wastes Vercel invocations & DB reads; 60s feels slow. Best kept as **zero-config fallback** when `wss://` is blocked. | **Kept as Fallback** |

### 2.2 Off-Tab / Background Notification Options (Tab Closed or Phone Locked)

| Option | Free / Student Quota & Card? | Browser & Mobile Reality | Privacy & Security | Verdict |
|---|---|---|---|---|
| **Web Push API (VAPID + Declarative Web Push)** (`web-push` on Vercel Node.js runtime) | **$0, no card, unlimited pushes** via FCM / Mozilla / Apple APNs web push endpoints. | Works on Desktop & Android Chrome/Edge/Firefox immediately after opt-in; works on **iOS/iPadOS 16.4+ when added to Home Screen (PWA)**; iOS/macOS 18.4+ Declarative Web Push (`web_push: 8030`) renders without waking JS and stays backwards-compatible with Service Workers. Does **not** work inside Instagram/X in-app WebViews. | Encrypted (`aes128gcm`) to browser endpoint. Still **never** include question text or anonymous sender info in push payloads — send generic alert + deep link. | **Recommended (Phase 2)** |
| **Outbound Creator Webhooks** (Discord / Slack / `ntfy.sh` / Custom HTTPS) | **$0, no card** (`ntfy.sh` free app/POST; Discord/Slack webhooks free). | Zero persistent connections; alerts creators on iOS without needing PWA install. Too technical for general users or askers waiting for an answer. | Requires strict SSRF guards (`https://` only, private IP blocklist, `redirect: "error"`, 3s timeout) + generic payload without private question text. | **Optional V2 Power-User Extra** |
| **Google Drive (`drive.file` / `changes.watch`) or Gmail API** | 15 GB / free, **but OAuth Testing mode caps at 100 users and expires refresh tokens every 7 days**. | **Wrong primitive:** Drive has no push-to-browser channel (`changes.watch` only posts 0-byte pings to *your* Search-Console-verified domain and expires every 1–7 days). `gmail.send` is a **restricted** scope requiring CASA security assessment; `drive.file` is a **sensitive** scope requiring Google OAuth verification. | Forces scary *"Google hasn't verified this app"* or extra consent screens during Google login/setup, hurting beta conversion. | **Rejected** |

---

## 3. Target Architecture (Phase 1 & Phase 2)

```text
[1. Domain Mutation (Ask / Follow-Up / Publish Answer / Like / Follow / Regret Delete / Mark Read)]
   ├─ Runs inside existing Postgres transaction (questions / thread_items / likes / follows + notifications)
   └─ Post-commit via waitUntil() (non-blocking, 3s timeout, never fails primary action):
        ├─ Phase 1: POST https://<SUPABASE_URL>/realtime/v1/api/broadcast
        │           topic: "user:<recipientUserId>:notifications" (private: true)
        │           payload: { kind: "created" | "sync", type?: NotificationType }  // ZERO PII / ZERO text
        └─ Phase 2: webPush.sendNotification(...) to recipient's push_subscriptions (high-priority types only)

[2. Signed-In Browser App Shell (AppShellNavigationHost)]
   ├─ Dynamically imports lightweight realtime client (~20-25 KB gz, 0 KB on public guest pages)
   ├─ Fetches short-lived (15 min) HS256/ES256 JWT from GET /api/notifications/realtime-token
   ├─ Subscribes to private channel with setAuth(token); disconnects when tab hidden >30s, reconnects on visible
   ├─ Relays events across same-origin tabs via BroadcastChannel("asides:notifications")
   ├─ Falls back seamlessly to conditional ETag polling (/api/notifications/unread-count) on WS error/disabled
   └─ On "created" / "sync":
        ├─ Refreshes unread dot via /api/notifications/unread-count
        ├─ Revalidates active /notifications, /inbox, or /drafts view in place
        └─ Optionally shows quiet Sonner toast ("New question in your inbox" + Open link) on other routes

[3. Closed Tab / Locked Phone (Phase 2 Opt-In)]
   └─ Service Worker (public/sw.js) + Web App Manifest (public/manifest.webmanifest)
      receives Declarative/Standard Web Push -> shows OS notification -> opens /inbox or /notifications
```

---

## 4. Detailed Implementation Plan

### Phase 1A — Complete Domain Notifications ("Even for Questions")

1. **Schema & Migration (`drizzle/0025_question-received-notifications.sql`):**
   - Add `"question_received"` to `notificationTypeValues` in [`app/db/schema/answers.ts`](file:///home/mahmoud-ahmed/Projects/Asides/app/db/schema/answers.ts#L37-L43).
   - Migration adds `'question_received'` to `public.notification_type`.
   - **Critical CI guard:** Do **not** create a partial index with `WHERE type = 'question_received'` in the same migration because [`verify-question-generation-migration.mjs`](file:///home/mahmoud-ahmed/Projects/Asides/scripts/verify-question-generation-migration.mjs#L115-L136) runs all migrations from `0018+` in a single Postgres transaction (which forbids referencing a newly added enum literal in the same transaction). Existing `notifications_recipient_created_idx` and single-transaction insert already cover queries and uniqueness.
   - In the same migration (inside a guarded `DO $$ BEGIN IF to_regclass('realtime.messages') IS NOT NULL AND to_regproc('auth.jwt()') IS NOT NULL THEN ... END IF; END $$;` block so local Docker `postgres:17` and CI pass cleanly), add a **permissive** RLS policy on `realtime.messages`:
     ```sql
     CREATE POLICY "asides_user_notifications_select"
       ON "realtime"."messages"
       FOR SELECT
       TO authenticated
       USING (
         realtime.messages.extension = 'broadcast'
         AND realtime.topic() = ('user:' || (select auth.jwt() ->> 'sub') || ':notifications')
       );
     ```
     *(Notice: NO `FOR INSERT` policy is granted to `authenticated`, so browser clients can only receive, never spoof broadcasts; and `(select auth.jwt() ->> 'sub')` uses `text` rather than `auth.uid()`'s `uuid` cast so Better Auth string IDs always work.)*

2. **Top-Level Question Notification Creation ([`ask-question.service.server.ts`](file:///home/mahmoud-ahmed/Projects/Asides/app/features/profiles/services/ask-question.service.server.ts)):**
   - Add `createQuestionReceivedNotification` in [`notification.service.server.ts`](file:///home/mahmoud-ahmed/Projects/Asides/app/features/notifications/services/notification.service.server.ts):
     - **Self-question suppression:** if `askerUserId === recipientUserId`, return `undefined` ([`specification.md`](file:///home/mahmoud-ahmed/Projects/Asides/docs/specification.md#L359)).
     - **Filtered-question suppression:** if `questionStatus === "filtered"` (muted phrase), return `undefined` so muted spam never bumps the unread dot or sends a live toast/push ([`specification.md`](file:///home/mahmoud-ahmed/Projects/Asides/docs/specification.md#L653)). *(Note: `follow_up_asked` can keep its existing DB row behavior for backward test compatibility while suppressing live toast/push for `filtered`.)*
     - **Anonymity defense-in-depth:** store `actorUserId: identityMode === "account_attributed" ? askerUserId : null`, AND update `toNotificationActor` ([`notification.service.server.ts`](file:///home/mahmoud-ahmed/Projects/Asides/app/features/notifications/services/notification.service.server.ts#L600-L605)) to mask `actor` for both `follow_up_asked` and `question_received` whenever `questionIdentityMode !== "account_attributed"`.
   - Wrap question insert + notification insert in `database.transaction(...)` inside `createDrizzlePublicQuestionStore.createQuestion` (matching `createFollowUpQuestion` in [`follow-up.service.server.ts`](file:///home/mahmoud-ahmed/Projects/Asides/app/features/threads/services/follow-up.service.server.ts#L541-L552)).
   - Owner AI question generation ([`question-generation.repository.server.ts`](file:///home/mahmoud-ahmed/Projects/Asides/app/features/question-generation/question-generation.repository.server.ts)) continues creating **no** notifications.

3. **Target Link, UI & Regret Sync:**
   - In [`notification.service.server.ts`](file:///home/mahmoud-ahmed/Projects/Asides/app/features/notifications/services/notification.service.server.ts#L614-L661): route `question_received` via the same safe target resolver as `follow_up_asked` (`/answer/${row.questionPublicId}` when `inbox` or `draft`, `/filtered` when `filtered`, `undefined` when answered/deleted).
   - In [`notification-list.tsx`](file:///home/mahmoud-ahmed/Projects/Asides/app/features/notifications/components/notification-list/notification-list.tsx#L30-L352): map `question_received` to `Inbox` icon, message `"You received a new question."`, and label `"Answer"` (or `"Inbox"` when `targetHref === undefined` / `/filtered`).
   - In [`asker-regret.service.server.ts`](file:///home/mahmoud-ahmed/Projects/Asides/app/features/profiles/services/asker-regret.service.server.ts#L141-L159): inside `deleteQuestionByAsker`, also delete matching `notifications` (`where(eq(notifications.questionId, questionId))`) and emit a silent `"sync"` broadcast so a silently deleted question leaves no ghost unread dot on the recipient's screen ([`specification.md`](file:///home/mahmoud-ahmed/Projects/Asides/docs/specification.md#L391)).

---

### Phase 1B — In-App Real-Time Delivery (Supabase Private Broadcast + `BroadcastChannel`)

1. **Environment Config ([`app/lib/env.server.ts`](file:///home/mahmoud-ahmed/Projects/Asides/app/lib/env.server.ts), [`app/lib/config.server.ts`](file:///home/mahmoud-ahmed/Projects/Asides/app/lib/config.server.ts), [`.env.example`](file:///home/mahmoud-ahmed/Projects/Asides/.env.example)):**
   - Add optional `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_JWT_SECRET` (or `SUPABASE_REALTIME_JWT_PRIVATE_KEY` + `SUPABASE_REALTIME_JWT_KID` for ES256 Signing Keys).
   - Validate all-or-nothing grouping cleanly: if Realtime vars are unset, the feature degrades cleanly to `ETag` polling (in `NODE_ENV !== "production"`, an optional local-dev-only in-memory `EventEmitter` SSE route `/api/notifications/dev-stream` can verify live updates in Playwright & `npm run dev` without Supabase credentials).
   - Expose **only** boolean `realtimeEnabled: boolean` in [`PublicAppConfig`](file:///home/mahmoud-ahmed/Projects/Asides/app/lib/config.types.ts) (never expose secrets in SSR payload).

2. **Server Realtime Publisher (`app/features/notifications/services/realtime-publisher.server.ts`):**
   - Expose a narrow interface (`publishNotificationSignal({ recipientUserId, kind, type })`) so swapping transport later (e.g., to Ably) touches one file.
   - Sign/publish via `POST ${SUPABASE_URL}/realtime/v1/api/broadcast` (`apikey: SUPABASE_SERVICE_ROLE_KEY`, `Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}`), `messages: [{ topic: "user:${recipientUserId}:notifications", event: "notification", private: true, payload: { kind, type } }]`, `AbortSignal.timeout(3_000)`.
   - Dispatch via a helper `runInBackground(promise)` wrapping `@vercel/functions`' `waitUntil` when `process.env.VERCEL` is present, catching and logging failures safely without failing user actions.
   - Call post-commit from all 7 mutation sites:
     - `submitPublicQuestion` (`kind: "created"`, `type: "question_received"`, only when `status === "inbox"` and notification inserted)
     - `submitThreadFollowUp` (`kind: "created"`, `type: "follow_up_asked"`, only when `status === "inbox"` and notification inserted)
     - `publishAnswer` (`kind: "created"`, `type: "question_answered"` / `"follow_up_answered"`)
     - `likeAnswer` (`kind: "created"`, `type: "answer_liked"`, when `notificationCreated`)
     - `followProfile` (`kind: "created"`, `type: "profile_followed"`, when `notificationCreated`)
     - `handleNotificationAction` (`mark_read` / `mark_all_read` -> `kind: "sync"`)
     - `deleteOwnQuestion` & `deleteQuestionByRecipient` (`kind: "sync"`)

3. **Realtime Token Route (`GET /api/notifications/realtime-token`):**
   - Add to [`app/routes.ts`](file:///home/mahmoud-ahmed/Projects/Asides/app/routes.ts) above `":username"`.
   - Guard with `requireCompletedProfileSessionFromContext(context)`.
   - Sign a short-lived **15-minute** JWT using Node's built-in `node:crypto` (zero extra JWT dependency) with header `{ alg: "HS256" | "ES256", typ: "JWT" }` and claims `{ sub: session.user.id, role: "authenticated", aud: "authenticated", iat, exp }`.
   - Return `{ url, anonKey, token, topic: "user:${session.user.id}:notifications", expiresAt }` with `Cache-Control: private, no-store`.

4. **Client Listener & Live UI Updates ([`app-shell-navigation-host.tsx`](file:///home/mahmoud-ahmed/Projects/Asides/app/components/layout/app-shell/app-shell-navigation-host.tsx), [`inbox.route.tsx`](file:///home/mahmoud-ahmed/Projects/Asides/app/features/inbox/routes/inbox.route.tsx)):**
   - Dynamically import `@supabase/realtime-js` (`RealtimeClient`) inside `AppShellNavigationHost` only when `app.realtimeEnabled` is true and the user has a completed session (**0 KB** on public guest routes).
   - **Connection conservation (Free-tier 200-connection guard):**
     - Connect only when `document.visibilityState === "visible"`. If hidden for >30s, close the WebSocket; on `visibilitychange === "visible"` or `online`, reconnect and call `unreadCountFetcher.load("/api/notifications/unread-count")`.
     - Proactively refresh `/api/notifications/realtime-token` at ~80% of TTL (~12 min) via `client.setAuth(newToken)`.
     - Use `BroadcastChannel("asides:notifications")` to mirror `mark_read` and incoming events across same-origin tabs instantly.
     - If WebSocket fails 3 times in a row, fall back automatically to conditional `ETag` polling (30s while visible).
   - **Live view refresh:**
     - On incoming `"created"` / `"sync"` signal: immediately refresh `/api/notifications/unread-count`.
     - If currently on `/notifications`: debounce-call `revalidator.revalidate()`.
     - If currently on `/inbox` (or `/drafts`): trigger a live loader refresh — **specifically** fix [`inbox.route.tsx`](file:///home/mahmoud-ahmed/Projects/Asides/app/features/inbox/routes/inbox.route.tsx#L120-L125) (whose current `currentUrl === nextUrl` check blocks `revalidator.revalidate()`) by checking an explicit `isRealtimeInboxRefresh` signal or using a route `useFetcher<typeof loader>()` for `/inbox` updates.
     - On other routes, for `kind === "created"` (`question_received`, `follow_up_asked`, `question_answered`, `follow_up_answered`), show a single calm Sonner toast via [`toasterMountStore`](file:///home/mahmoud-ahmed/Projects/Asides/app/components/shared/action-toast/action-toast.tsx#L43-L73) with a direct `"View"` link (never showing question text or hidden sender info).

---

### Phase 2 — Off-Tab / Lock-Screen Delivery (Opt-In Web Push with VAPID)

1. **Env & Dependencies:**
   - Add `web-push` (server-only in `vite.config.ts` `serverOnlyDependencies`, used exclusively in Vercel's **Node.js** runtime) + optional `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:...`).
2. **Schema (`drizzle/0026_push-subscriptions.sql`):**
   - Table `push_subscriptions`: `id`, `userId` (`FK authUsers.id ON DELETE CASCADE`), `endpoint` (`text` unique), `p256dh`, `auth`, `userAgentLabel` (coarse browser/OS family only), `createdAt`, `lastUsedAt`, `failureCount`.
   - Include `ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY` + `REVOKE ALL PRIVILEGES ON TABLE public.push_subscriptions FROM anon, authenticated` (matching [`0017_supabase_security.sql`](file:///home/mahmoud-ahmed/Projects/Asides/drizzle/0017_supabase_security.sql)).
   - Optional per-user boolean preferences (`pushQuestionsEnabled`, `pushAnswersEnabled`, `pushSocialEnabled` defaulting `false` for likes/follows) on a small `notification_preferences` table or `profiles`.
3. **Endpoints & Service Worker:**
   - `POST /api/notifications/push-subscription` & `DELETE /api/notifications/push-subscription` (origin check, Zod validation verifying `endpoint` is `https:` and not private IP/localhost, completed-profile session guard, capped at e.g. 10 devices per user).
   - `public/sw.js` (minimal ~45-line Service Worker handling `push` + `notificationclick`, with **no** aggressive fetch caching that could interfere with SSR/HTML cache headers) + `public/manifest.webmanifest` (`"display": "standalone"` so iOS 16.4+ Home Screen installs support Web Push).
   - Send **Declarative Web Push** compatible JSON (`{ web_push: 8030, notification: { title, body, navigate, app_badge } }`) — iOS/macOS 18.4+ renders natively without waking JS, while Chrome/Firefox/Edge Service Workers parse the same `notification` object and call `self.registration.showNotification(...)`.
   - **Privacy rule:** Push payload contains **only** generic copy (`"New question"` / `"Someone sent a question to your inbox."`) + `navigate: "/inbox"`, never question text or anonymous sender hints.
   - Auto-delete subscriptions on `404` / `410` responses from the push service, and cap retries (`failureCount >= 5` deletes stale rows).
4. **UI Opt-In (Settings + Contextual Banner):**
   - Settings control under `/settings/notifications` (or `/settings/privacy`) showing current browser permission state, enable/disable toggle, and iOS *"Share -> Add to Home Screen"* hint when opened in mobile Safari outside standalone mode. Never auto-trigger `Notification.requestPermission()` on page load.

---

## 5. Plan Review & Validation Matrix

| Area | Potential Failure / Edge Case | How This Plan Validates & Mitigates It |
|---|---|---|
| **Vercel Hobby Limits** | 4.5 MB payload, 300s timeout, **4 hrs** Active CPU, **360 GB-hr** Provisioned Memory cap | No SSE/WebSocket runs on Vercel in prod; Realtime WebSockets live on Supabase and Web Push sends run quickly via `waitUntil()` with 3s abort timeout. |
| **Supabase Free Limits** | **200** concurrent Realtime connections; **2M** messages/mo; 7-day inactivity pause | Background tabs disconnect after 30s (`visibilitychange`); cross-tab `BroadcastChannel` keeps 1 socket per browser; daily `/api/cron/cleanup` (`03:00 UTC`) keeps project active. |
| **Better Auth vs Supabase RLS** | `authUsers.id` is `text` (non-UUID Better Auth IDs), and Better Auth doesn't issue Supabase JWTs | Custom short-lived JWTs signed server-side (`sub: session.user.id`, `role: "authenticated"`) paired with `(select auth.jwt() ->> 'sub')` (`text`, never `auth.uid()`). |
| **Migration Rehearsal (`CI`)** | [`verify-question-generation-migration.mjs`](file:///home/mahmoud-ahmed/Projects/Asides/scripts/verify-question-generation-migration.mjs) runs pending migrations in 1 txn against plain `postgres:17` | No partial index referencing `'question_received'` inside the same migration; Supabase `realtime.messages` RLS is wrapped in `IF to_regclass('realtime.messages') IS NOT NULL`. |
| **Anonymity & Privacy** | Leaking `account_anonymous` sender or private question text over Realtime/Web Push/logs | `actorUserId` masked on `question_received`/`follow_up_asked` unless `account_attributed`; Realtime & Web Push payloads omit text and actor info entirely; `realtime.messages` allows `SELECT` only (no client `INSERT`). |
| **Muted / Filtered / Self / Regret** | Alerting owner on self-asks, AI batches, muted spam, or deleted regret questions | Self-asks & AI batches suppressed; `filtered` questions produce no unread/push/toast spam; asker regret deletion removes the notification row and emits silent `"sync"`. |
| **Blocked WebSockets / Hostile WebViews** | In-app browsers or corporate proxies blocking `wss://` | Automatic fallback to existing conditional `ETag`/`304` polling on `/api/notifications/unread-count` + focus/visibility refresh; core no-JS ask/answer forms remain untouched. |
| **Inbox Live Refresh Trap** | `inbox.route.tsx` `shouldRevalidate` returns `false` when URL is unchanged | Plan explicitly calls out bypassing/updating that guard via route `fetcher` or explicit realtime flag so `/inbox` updates live. |
| **Zero-Overengineering Check** | Adding queues, Redis, Kafka, GraphQL subscriptions, or separate WebSocket servers | Explicitly avoided. Reuses Postgres + Supabase Free + Vercel `waitUntil()` + `BroadcastChannel` + existing `ETag` polling and `Sonner` toasts. |

---

## 6. Verification & Rollout Checklist

1. **Unit & Service Tests (Vitest):**
   - `notification.service.server.test.ts`: `question_received` creation, self-ask suppression, `filtered` suppression, `account_anonymous` actor masking, `/answer/:publicId` href resolution.
   - `ask-question.service.server.test.ts`: transaction inserts both question and `question_received` notification for `inbox`, suppresses for self-ask/dropped/filtered.
   - `asker-regret.service.server.test.ts`: deleting an unanswered question deletes its `question_received`/`follow_up_asked` notification row.
   - `realtime-publisher.server.test.ts`: verifies `POST /realtime/v1/api/broadcast` shape, non-PII payload, and graceful error swallowing on timeout/network failure.
   - `realtime-token.route.test.ts`: rejects anonymous/incomplete sessions (`302`), mints valid `HS256`/`ES256` JWT with `sub === session.user.id` and `Cache-Control: private, no-store`.
   - `app-shell.test.tsx`: verifies `BroadcastChannel` sync, visibility disconnect/reconnect, fallback to polling, and `inbox.route.tsx` live refresh.
2. **PostgreSQL & Migration Checks:**
   - `npm run db:verify-migration` (confirm `0017 -> latest` single-transaction migration passes on plain `postgres:17`).
   - `npm run db:migrate` & `npm run test:postgres`.
3. **End-to-End Tests (`npm run test:e2e`, Desktop & Mobile Chromium):**
   - Open signed-in Tab A (`/inbox` or `/feed`) -> submit anonymous & attributed questions in guest/other session Tab B -> verify Tab A unread badge updates and `/inbox` refreshes live without manual reload -> delete via regret -> verify badge clears silently.
   - Verify no-JS public ask flow still passes unchanged, zero horizontal overflow, and zero console/server errors.
4. **Pre-PR Validation Gate (`AGENTS.md`):**
   - `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
5. **Live Staging Smoke Test (Supabase + Vercel):**
   - Confirm RLS on `realtime.messages` blocks subscribing to another user's `user:<otherId>:notifications` topic (`unauthorized`) and blocks client `channel.send()` (`unauthorized`).
   - Verify Web Push end-to-end on Chrome Desktop, Android Chrome, and iOS Safari Home Screen PWA (Phase 2).
