# GEN V — Production Deployment & Operations Guide

## 1. Architecture Overview
- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 (`src/`)
- **Backend API**: Express 5 (`server/` + Vercel Serverless Function `api/[...path].ts`)
- **Database, RLS & Storage**: Supabase PostgreSQL + Row Level Security + Private Supabase Storage Bucket (`payment-receipts`)
- **Authentication**:
  - **Members, Pod Leaders & Admins**: Genuine Google OAuth 2.0 + OpenID Connect (`openid email profile` with PKCE `S256`, `state`, and `nonce`) + separate YouTube Data API v3 (`youtube.readonly`) channel ownership verification.
  - **Founders (2 Independent Accounts)**: Isolated `/founders` portal using bcrypt-hashed email/password credentials initialized via `FOUNDER_SETUP_KEY`.
- **Subscription Billing**: Manual Bank Transfer + Private Payment Screenshot Verification (`Pending Verification` → Founder `APPROVE PAYMENT` / `REJECT PAYMENT`).

---

## 2. Supabase Production Setup
1. Create a new project in [Supabase Dashboard](https://supabase.com/dashboard).
2. Apply the versioned SQL migrations in `supabase/migrations/`:
   - Option A (Supabase CLI):
     ```bash
     supabase link --project-ref <your-project-ref>
     supabase db push
     ```
   - Option B (Supabase SQL Editor): Run `supabase/migrations/20261126000001_initial_genv_schema.sql` followed by `supabase/migrations/20261126000002_production_auth_payments_storage_rls.sql`.
3. Copy from **Supabase Project Settings → Database / API**:
   - `DATABASE_URL` (Connection Pooler URI)
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (**Server-only — never expose in `VITE_*`!**)

---

## 3. Google Cloud Console Setup (OAuth 2.0 + YouTube Data API v3)
1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Enable **YouTube Data API v3** under **APIs & Services → Library**.
3. Configure **OAuth Consent Screen**:
   - Scopes: `openid`, `email`, `profile`, and `https://www.googleapis.com/auth/youtube.readonly`.
4. Under **Credentials → Create Credentials → OAuth client ID (Web application)**:
   - **Authorized JavaScript origins**:
     - `https://gen-v-nine.vercel.app`
     - `http://localhost:3000` (for local testing)
   - **Authorized redirect URIs**:
     - `https://gen-v-nine.vercel.app/api/auth/google/callback`
     - `http://localhost:3000/api/auth/google/callback`
5. Copy `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (**Server-only!**), plus optional `YOUTUBE_API_KEY`.

---

## 4. Vercel Environment Variables
Add all variables from `.env.example` in **Vercel → Project Settings → Environment Variables**, then redeploy `main`.

---

## 5. Configuring the 2 Independent Founder Accounts & Real Bank Details
1. Visit `https://gen-v-nine.vercel.app/founders` (no link to `/founders` exists anywhere on public pages).
2. Switch to **Initial Setup (0/2)** and enter your `FOUNDER_SETUP_KEY` to create **Founder #1** and **Founder #2** with distinct emails and strong passwords (`>= 10` characters). Once 2 Founders exist, initial setup permanently locks.
3. Inside `/founders` → **Bank Account, Plans & Referrals**, replace the placeholder bank details (`GEN V TECHNOLOGIES` / `Example Bank` / `0123456789`) with your live corporate bank account anytime without code changes.
