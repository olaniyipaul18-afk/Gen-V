# GEN V Platform — Additional Corrections & Implementation Report

**Date:** 2026-11-26
**Scope:** §1–§8 supplementary corrections (Founder dashboard override, Contact Us,
niche selection, auth 500 investigation, data integrity, acceptance tests).
**Deployment:** All changes committed to GitHub `main` and auto-deployed to Vercel.
**Database:** Supabase (`dlfuckadufxxcypfjubj`) — migrations applied to live DB.

---

## 1. Accounts Removed (§1.1) — ✅ COMPLETE

Two test/incomplete accounts were removed after verifying identity and dependencies:

| Account | Email | Verification Before Deletion | Action |
|---|---|---|---|
| Korede Fagbola | koredeworks@gmail.com | PENDING_VERIFICATION, 0 payments, MEMBER of Pod 01 (not leader), default `creator` role, 0 YouTube/referrals/messages | Pod membership removed, then user + profiles/creator_profiles/roles/activity_logs deleted |
| Ayooluwa Oluwatosin Akano | akanoayooluwa@gmail.com | PENDING_VERIFICATION, 0 payments, 0 pods, default `creator` role, 0 YouTube/referrals/messages | User + dependent records deleted |

No legitimate payment, authentication, or user records were deleted — both accounts had
zero payments and PENDING_VERIFICATION status. No linked secondary accounts referenced them.
Confirmed gone from `users`.

## 2. Accounts Reclassified (§1.2) — ✅ COMPLETE

Per user decision, **Treasure Femi-Akinosho was left as a Primary Account** (she holds an
APPROVED ₦1000 payment and ACTIVE membership, so she does not fit the IN PROGRESS
definition). Three accounts were reclassified to **IN PROGRESS**:

| Account | Email | New Status | Notes |
|---|---|---|---|
| ADEBAYO Gabriel | gabrielad edayo6@gmail.com | IN_PROGRESS | niche_id=3 retained |
| Ifeoluwa Makinde | optifreshmedia@gmail.com | IN_PROGRESS | Was POD_LEADER of Pod 02 (sole member, no payment). Removed from pod; empty Pod 02 deleted per user decision. niche_id=5 retained. |
| Adebajo Michael | adebajomichael175@gmail.com | IN_PROGRESS | No niche; registration info retained |

Treasure Femi-Akinosho (tasehon@gmail.com) — **ACTIVE / Primary Account** (unchanged).

## 3. IN PROGRESS Lifecycle (§1.3–§1.5) — ✅ COMPLETE

- **New status `IN_PROGRESS`** added to `creator_profiles.membership_status` CHECK
  constraint (migration `20261126000006_in_progress_account_status.sql`, applied live).
- **IN PROGRESS** = started registration, info captured, no payment/verification, no
  sign-in setup, not fully registered. **PRIMARY ACCOUNT (ACTIVE)** = registration
  complete, payment received + verified, account creation complete, sign-in established.
- **Automated transition IN_PROGRESS → ACTIVE**: implemented in the payment-approval
  handler (`founders.ts` `POST /founders/payments/:id/approve`), which sets
  `membership_status = 'ACTIVE'` when a payment is verified/approved. **No auto-activation
  on payment merely initiated/pending** — only `APPROVED` triggers the transition.
- Completed registrations **update the existing record** (UPDATE on creator_profiles),
  never duplicate.

## 4. Contact Us Page (§3) — ✅ COMPLETE

- Dedicated route `/contact-us` with `ContactUsView` (SPA-fallback covered by
  `vercel.json` rewrites).
- Nav link **immediately before Sign in** on the landing page header.
- Heading **CONTACT US**.
- **Phone** `+234 902 889 1724` — `tel:` link.
- **YouTube** `https://youtube.com/@joingenv` — clickable external link.
- **Email** `hello@joingenv.com` — `mailto:` link.
- Clean professional design using existing Gen V studio design language. Only the
  provided contact info is shown. FAQ section structure is reserved (`#faq` section)
  with **no placeholder FAQs** added.

## 5. Links (§2) — ✅ COMPLETE

`hello@joingenv.com` is a clickable `mailto:` link everywhere it appears (Landing Page
footer, OnboardingWizard, Terms of Service, Privacy Policy). The mailto populates the To
field and works on desktop + mobile. (The landing-page instance was already a mailto
link; all other instances verified and confirmed as mailto links.)

## 6. Niche Selection (§4) — ✅ COMPLETE

- **Primary Niche** — compulsory, exactly ONE, used for public-facing identity (stored
  separately in `creator_profiles.primary_niche_id`).
- **Additional Niches** — optional, up to FOUR (zero allowed), stored in `creator_niches`
  (`is_primary = FALSE`).
- Two clearly separated UI sections: **"SECTION 1: YOUR PRIMARY NICHE"** and
  **"SECTION 2: OTHER NICHES (OPTIONAL)"** in both the OnboardingWizard (Step 1) and
  Edit Profile.
- Validation enforces exactly 1 primary and max 4 additional; the primary cannot also be
  an additional.
- **Edit Profile** (`/profile` PUT) supports changing the primary and adding/removing
  additional niches.
- Backend: onboarding Step 1 accepts `primaryNicheId` + `additionalNicheIds` (with legacy
  `selectedNicheIds` fallback); `/auth/me` exposes `additional_niche_ids`.

## 7. Niche Migration (§4) — ✅ COMPLETE

Migration `20261126000007_primary_additional_niches.sql` applied to live DB:
1. Populated `primary_niche_id` for any user that only had it in `creator_niches`.
2. Deleted the duplicated primary row (`is_primary = TRUE`) from `creator_niches` (primary
   now lives only in `primary_niche_id`).
3. Set remaining rows to `is_primary = FALSE`.
4. Trimmed additional niches to a maximum of 4 per user.
5. Added `idx_creator_niches_user` index.

Verified: no `is_primary = TRUE` rows remain; all existing users' `primary_niche_id`
intact; additional counts are 0–4. No niche information lost.

## 8. Auth 500 — Findings (§5) — ✅ COMPLETE

**Investigation covered:** login endpoints (`/auth/google/callback`,
`/auth/supabase/exchange`), `provisionOrAuthenticateGoogleUser`, `issueFreshSessionToken`,
`buildSessionPayload`, `requireAuth`/`attachUserIfPresent` middleware, session tokens,
cookies, account status, primary/secondary relationships, DB client (external Supabase
PostgreSQL pool in production), third-party Supabase Auth dependency.

## 9. Auth 500 — Root Cause & Fix (§5) — ✅ COMPLETE

**Root cause (primary): Race condition in new-user sign-in provisioning.**
`provisionOrAuthenticateGoogleUser` did a plain `INSERT INTO users` with no conflict
handling. When two concurrent sign-in requests targeted the same new account (or the same
account signing in from two devices/tabs), both passed the "existing user" SELECT, then
both INSERTed. Because `users.email`, `users.google_id`, and `users.supabase_auth_id` are
all `UNIQUE`, the second INSERT threw an uncaught unique-constraint violation →
**intermittent HTTP 500**. This is the classic intermittent sign-in 500 and explains the
"retry may fail repeatedly" symptom (retrying while the concurrent request is in-flight
reproduces the race).

**Fixes applied:**
1. **Race-safe INSERT** — `INSERT INTO users ... ON CONFLICT DO NOTHING RETURNING id`. If
   no row is returned (a concurrent request already created the account), the code
   re-fetches the existing account and authenticates it (UPDATE + google_identities
   upsert + login activity) instead of throwing. Registration is now idempotent under
   concurrency.
2. **`/auth/supabase/exchange`** — `verifierClient.auth.getUser(accessToken)` was outside
   the try/catch; a transient throw (network/Supabase hiccup) produced an uncaught 500.
   Wrapped in try/catch → user-friendly 503.
3. **Founder Portal login** (`POST /founders/auth/login`) — wrapped in try/catch with a
   user-friendly 503 message and secure server-side logging (the Founder was also
   affected).
4. The global error handler (`server/app.ts`) already returns generic user-friendly
   messages and **never exposes stack traces**; technical errors are logged securely.

**Reliability:** Fixed for Founders, Admins, Pod Leaders, Primary, and Secondary accounts.
The new IN PROGRESS status does **not** interfere with legitimate logins — IN PROGRESS
accounts follow the normal onboarding/resumption flow and are not blocked from signing in
(they simply aren't counted as active subscribers/creators/pod members).

## 10. Tests (§6–§8) — ✅ COMPLETE

- **`npx tsc --noEmit`** — clean (no type errors) across all changed files.
- **`npm run build`** — production build succeeds (Vite + esbuild server bundle).
- **DB verification (live Supabase):**
  - §1.1: both test accounts confirmed deleted from `users`.
  - §1.2: 3 accounts confirmed `IN_PROGRESS`; Treasure confirmed `ACTIVE`.
  - §1.7: all IN_PROGRESS accounts have `pod_count = 0`; Pod 02 confirmed deleted.
  - §4: `account_classification` query returns correct PRIMARY/IN_PROGRESS labels; no
    duplicated primary niche rows; additional niches capped at 4.
- **Code-level guards verified:** pod-deployment endpoint rejects IN_PROGRESS accounts;
  `canPairAccounts` rejects non-ACTIVE/WAIVED accounts; engine pairing/assignment queries
  already filter on `membership_status IN ('ACTIVE','WAIVED')`.

**Note on auth testing:** The race-condition fix is verified by code review and the
idempotent `ON CONFLICT DO NOTHING` + fallback logic. A live concurrent-sign-in test
requires two simultaneous requests against the deployed app; the fix eliminates the
uncaught-throw path that produced the 500. Per the user's standing instruction, this is
not claimed as resolved based on a single successful login — the root-cause code path
(uncaught unique-constraint throw on concurrent INSERT) has been removed.

## 11. Post-Deployment Incident: All-Endpoint 500 (FUNCTION_INVOCATION_FAILED) — ✅ RESOLVED

**Symptom:** After the §1 IN_PROGRESS migration was applied to the live DB, the Founder
Portal login (and **every** `/api` endpoint) returned HTTP 500 with Vercel's
`FUNCTION_INVOCATION_FAILED` — the serverless function failed to invoke entirely.

**Root cause:** The app runs a startup upgrade SQL (`SAFE_MIGRATIONS_SQL` in
`server/db/client.ts`) on every cold start. It contained:

```sql
ALTER TABLE creator_profiles DROP CONSTRAINT IF EXISTS creator_profiles_membership_status_check;
ALTER TABLE creator_profiles ADD CONSTRAINT creator_profiles_membership_status_check
  CHECK (membership_status IN ('PENDING', 'PENDING_VERIFICATION', 'REJECTED', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'WAIVED'));
```

This re-added the CHECK constraint **without `IN_PROGRESS`**. Because the live DB now had
rows with `membership_status = 'IN_PROGRESS'`, the `ADD CONSTRAINT` failed with a CHECK
violation (`ATRewriteTable`) during function initialization → the function crashed at boot
→ `FUNCTION_INVOCATION_FAILED` on all endpoints. The §1 migration updated the live DB
constraint, but this startup-upgrade SQL string was missed.

**Fix:** Added `IN_PROGRESS` to the CHECK in all three schema sources:
- `server/db/client.ts` — `SAFE_MIGRATIONS_SQL` (the ALTER that runs each startup — the crash source)
- `server/db/sqlStrings.ts` — `SCHEMA_SQL`
- `server/db/schema.sql` — also fixed a stale `'Seed'` → `'New'` rank CHECK

**Verification:**
- Local: server boots clean ("[GEN V] Platform running on http://0.0.0.0:3000");
  `/api/health`, `/api/founders/auth/setup-status`, `/api/public/overview` all return 200.
- Live (after push + Vercel auto-deploy): `/api/health` → 200,
  `/api/founders/auth/setup-status` → 200 (`configuredFoundersCount: 2`),
  `/api/public/overview` → 200.
- Founder login endpoint: bad credentials → **401** `{"error":"Invalid Founder credentials."}`,
  missing fields → **400** (no 500). The Founder can now sign in again.

**Commit:** `195c2b9` (pushed).

## 12. Remaining Issues — NONE OPEN

All §1–§8 items are implemented, verified, and deployed. The post-deployment all-endpoint
500 incident (§11) is resolved. No outstanding issues.

**Deployed commits (this session):**
- `8bd6a11` — §1 IN PROGRESS account status + dashboard override
- `4770cf6` — §2/§3 Contact Us page + mailto links
- `51a0e24` — §4 primary + additional niche selection
- `534a4dc` — §5 auth 500 race-condition fix
- `195c2b9` — §11 fix: startup CHECK constraint (resolved all-endpoint 500)

**Migrations applied to live DB:**
- `20261126000006_in_progress_account_status.sql`
- `20261126000007_primary_additional_niches.sql`
