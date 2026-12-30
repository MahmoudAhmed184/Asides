# Asides

Creator-owned Q&A profiles with private inboxes, published answer threads, inline follow-ups, real-time notifications, and built-in moderation.

Live deployment: [asides.vercel.app](https://asides.vercel.app)

## What It Does

- **Shareable creator profiles (`/:username`)**: Anyone can ask an anonymous or signed-in question without creating an account.
- **Private inbox and drafting (`/inbox`, `/drafts`)**: Incoming questions stay private until the creator answers and publishes them.
- **Public answer threads (`/:username/a/:id`)**: Published answers support likes, follows, a chronological `/feed`, and optional follow-up questions.
- **Moderation and safety**: Keyword filtering, sender blocking, abuse reporting with platform-side accountability, and an admin moderation queue (`/admin`).
- **Real-time updates and Web Push**: Live inbox/notification delivery via Supabase Realtime plus opt-in browser push notifications (`/sw.js`).
- **Dynamic Open Graph cards**: On-demand Satori + Resvg profile share images (`/api/og/profile/:username`).
- **Optional BYOK question prompts**: Creators can connect their own Gemini API key (encrypted at rest with versioned key rotation) to generate prompt suggestions.

## Stack

- **Frontend / SSR**: React Router v8 (Framework Mode), React 19, TypeScript, Vite 8, Tailwind CSS v4, Radix UI
- **Backend / Data**: PostgreSQL, Drizzle ORM, Better Auth (Google OAuth), Supabase Realtime, Web Push
- **Testing & CI**: Vitest, Playwright, GitHub Actions CI + post-deploy smoke checks on Vercel

## Local Development

```bash
npm install
npm run db:local:up
npm run db:migrate
npm run db:seed:demo
npm run dev
```

Copy `.env.example` to `.env` before starting and fill in your local PostgreSQL and Google OAuth credentials.
