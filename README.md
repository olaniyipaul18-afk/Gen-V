# GEN V (Generation Value) — Creator Growth & Development Operating System

**GEN V** (spelled `GEN` followed by a capital `V`) is a full-stack YouTube creator-growth and development SaaS/community platform engineered to help participating creators reach **1,000+ YouTube subscribers within 360 days** through a structured, accountable **3-a-Day Peer Discovery & Subscribe-to-Subscribe Engine**, **40-Member Niche Pods**, **Reciprocity Credit Ledger**, and a comprehensive **Creator Academy, Conferences, Workshops, Mentorship & Collaboration Hub**.

---

## Core Architecture & Technical Stack

- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 + Vite 8 (Dark Creator Studio theme by default with instant Light Mode toggle, desktop sidebar + mobile bottom navigation & slide-out drawer).
- **Backend**: Node.js + Express 5 + TypeScript modular REST API (`/api/*`).
- **Database**: Relational **PostgreSQL** (`server/db/schema.sql` — 47 tables with foreign keys, constraints, and indexes) + **Row Level Security** (`server/db/rls.sql`).
  - Runs out-of-the-box using persistent embedded PostgreSQL 19 (`@electric-sql/pglite` stored in `./data/pgdata`), and seamlessly connects to any external PostgreSQL / Supabase / Neon cluster when `DATABASE_URL` is set in `.env`.
- **Security**:
  - **AES-256-GCM encryption at rest** (`server/lib/crypto.ts`) for creator phone numbers and OAuth tokens.
  - Phone numbers are strictly hidden on public Discovery cards and decrypted only for the account owner, their assigned Pod Leader, or Platform Admins.
  - PostgreSQL RLS session scoping (`withRlsContext`) + strict role-based server middleware (`creator`, `pod_leader`, `admin_moderator`, `community_admin`).
- **External Integrations (Never Breaks When Unconfigured)**:
  - **YouTube Data API v3 & Google OAuth 2.0** (`server/services/youtube.ts`): Live server-side lookup & 15-minute caching when `YOUTUBE_API_KEY` / `GOOGLE_CLIENT_ID` are provided, with automatic graceful fallback to Manual/Pod-Leader proof review.
  - **Paystack ₦500/month Membership** (`server/routes/onboarding.ts`): Live transaction initialization when `PAYSTACK_SECRET_KEY` is provided, with sandbox/admin activation fallback.

---

## Instant Demo Accounts (Password for all: `GenV2026!`)

| Role | Email | Creator Name | Highlights |
| :--- | :--- | :--- | :--- |
| **Creator** | `creator@genv.africa` | Tunde Adeyemi | 247 / 1,000 subs (`Spark`, 3 away from `Riser`!), 14d streak, 1/3 daily tasks done & 2 ready to complete live |
| **Pod Leader** | `podleader@genv.africa` | Chidinma Okafor | Pod 01 Leader, 542 subs (`Builder`), 2 pending pod screenshot proofs to approve, decrypted pod outreach contacts & bi-monthly policy audit |
| **Moderator** | `moderator@genv.africa` | Ibrahim Musa | 780 subs (`Trailblazer`), 72h SLA confidential member reports, freeze/unfreeze & appeals queue |
| **Community Admin** | `admin@genv.africa` | Korede Fagbola | 1,045 subs (`Icon`), full platform control, 30 Pods, Automation Engine runner, unlimited Niche editor, broadcasts & API settings |
| **Paused State** | `paused@genv.africa` | Damilola Bakare | Preview of 48h `PAUSED` freeze banner, outbound recovery steps, Leave of Absence, and Appeals UX |

---

## Running Locally & Deploying

```bash
# Install dependencies
npm install

# Build frontend & start unified server on 0.0.0.0:3000
npm run build
npm start

# Reset & re-seed the PostgreSQL database (optional)
npm run db:reset
```

See `.env.example` for optional `DATABASE_URL`, `YOUTUBE_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `PAYSTACK_SECRET_KEY` environment variables.
