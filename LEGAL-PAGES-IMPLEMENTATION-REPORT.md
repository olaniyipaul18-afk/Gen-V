# GEN V — Public Privacy Policy & Terms of Service Implementation Report

**Date:** 2026-11-26
**Deployment:** `dpl_NqiznV3tS7kQRKc3J3DxqYzyEmw2` — READY / PROMOTED on production
**Commit:** `9494a1b` — "feat: add public Privacy Policy and Terms of Service pages"
**Live URLs:**
- https://joingenv.com/privacy-policy
- https://joingenv.com/terms

## 1. Pages Created

### Privacy Policy — `/privacy-policy`
- **File:** `src/views/PrivacyPolicyView.tsx`
- **Access:** Public, no auth required (works logged-in or logged-out).
- **Covers all 15 required sections:**
  1. Introduction and Scope
  2. Information Collected During Account Registration
  3. Personal Information and Profile Details
  4. Google Account Authentication and Sign-In (OAuth 2.0 / OpenID Connect / PKCE)
  5. YouTube Account Connection and YouTube Data API Integration (`youtube.readonly` scope)
  6. Information Accessed Through YouTube (channel ID, URL/handle, title, description, thumbnail, subscriber/video/view counts)
  7. How Collected Information Is Used
  8. How User Information Is Stored, Protected, and Retained
  9. Third-Party Services (Google, Supabase, Resend)
  10. Google and YouTube API Services — Usage and Data Handling (Google API Services User Data Policy **including Limited Use**)
  11. User Rights and Control (access/export, correction, deletion, withdraw consent)
  12. Account Deletion and Data Deletion Procedures
  13. Cookies and Similar Technologies
  14. Policy Updates
  15. Contact Information for Privacy-Related Enquiries (hello@joingenv.com)
- **Grounded in actual implemented practices** — no invented data collection, security, integrations, or retention periods. All details verified against the codebase (DB schema, auth routes, YouTube service, email service, privacy-export/delete endpoints).

### Terms of Service — `/terms`
- **File:** `src/views/TermsOfServiceView.tsx`
- **Access:** Public, no auth required.
- **Foundation:** Reuses the existing dashboard "GEN V Community Rules" content as the public Terms of Service.
- **Shared content source:** Both the dashboard Rules drawer and the public Terms read from the **same `community_rules` database table** via:
  - Dashboard: `GET /api/rules` (`requireAuth`) → `server/routes/creator.ts:1103`
  - Public: `GET /api/public/terms` (no auth) → `server/routes/community.ts` (new)
  - **Identical SQL** (`community_rules WHERE is_active = TRUE ORDER BY section_code ASC`). The dashboard version additionally returns the user's `rule_acceptances`; the public version returns the rules + version + lastUpdated. No contradictory duplicates — a single source of truth.
- **Original rules preserved verbatim** (RULE-01 through RULE-06): Genuine Peer Discovery, Daily 11:59 PM Accountability, Minimum 4 Quality Uploads, Content Standards & Quarterly Audit, Leave of Absence, Privacy & NDPA. Nothing removed, rewritten, or weakened.
- Added a public-facing "Acknowledgment and Acceptance" section (Section 14) for the public context.

## 2. Where Links Were Added
- **Landing page footer** (`src/views/LandingPage.tsx`): Added "Privacy Policy" and "Terms of Service" links in the footer's right-hand block, alongside the existing email contact. Works on desktop and mobile (footer is responsive `flex-col sm:flex-row`). No redesign of the landing page.

## 3. Route Wiring & Tech
- **`src/App.tsx`:**
  - Added `isPrivacyPolicyRoutePath()` and `isTermsRoutePath()` helpers.
  - Dispatch both public routes **before** the `!user` landing branch, so they render with or without an account (no auth redirect).
  - Added a `useEffect` to set dynamic `document.title` for SEO on each route (and the Founders Portal).
- **Deep-link / refresh safe:** `vercel.json` catch-all rewrite `/((?!api/|assets/).*)` → `/index.html` handles both routes on direct load and refresh (no 404). Confirmed live.
- **New public API:** `GET /api/public/terms` (no auth) in `server/routes/community.ts`.
- **TypeScript** compiles cleanly; **production build** succeeds.

## 4. Verification (Logged-Out)
All tested against live production `https://joingenv.com`:

| Check | Result |
|---|---|
| `/privacy-policy` (direct + refresh) | HTTP 200 ✓ |
| `/terms` (direct + refresh) | HTTP 200 ✓ |
| `/privacy-policy/` and `/terms/` (trailing slash) | HTTP 200 ✓ |
| `/api/public/terms` (no auth) | HTTP 200 ✓ |
| `/api/health` | HTTP 200 ✓ |
| `/` (landing) | HTTP 200 ✓ |
| `/api/rules` (dashboard, should require auth) | HTTP 401 ✓ (unchanged) |
| Footer links present in built bundle | ✓ |
| No auth middleware on new routes | ✓ |
| Dashboard Rules unchanged | ✓ (same `community_rules` source) |

## 5. Retention Schedule — Implemented (NDPA)
Following user approval, the data-retention schedule has been **implemented in code** and reflected in the Privacy Policy (Sections 8 and 12). The Privacy Policy no longer has an open "not yet defined" note.

**Implementation:**
- **New table `financial_records_archive`** (`server/db/client.ts` safe-migrations): stores minimized payment/financial records with **no FK to `users`**, so it survives the account-deletion cascade. Deliberately contains **no** `user_id`, `user_email`, `bank_account_name_snapshot`, or `bank_account_number_snapshot` columns — only financial facts + receipt storage reference.
- **`server/services/retention.ts`** (new):
  - `archiveFinancialRecords(userId)` — copies minimized `payment_submissions` + `subscription_payments` into the archive. Called **before** `DELETE FROM users` in the account-deletion endpoint.
  - `runRetentionCleanup()` — periodic cleanup enforcing the schedule (idempotent).
- **Account deletion endpoint** (`server/routes/onboarding.ts`): now archives financial records before deleting the user; updated response message to note financial records are retained.
- **Scheduler** (`server/index.ts`): retention cleanup runs once at startup, then every 24 hours (cleared on graceful shutdown).

**Retention periods enforced:**

| Category | Period | Mechanism |
|---|---|---|
| Account/profile/YouTube/growth/community data | While active; deleted on account deletion | Existing cascade delete |
| In-app notifications | 90 days | `runRetentionCleanup` |
| Waitlist submissions | 12 months | `runRetentionCleanup` |
| Payment & financial records | 6 years (survives deletion, identifiers minimized) | `archiveFinancialRecords` + `runRetentionCleanup` |
| Security/audit logs (`activity_logs`, `admin_actions`) | 24 months | `runRetentionCleanup` |
| Backups | 30 days | Platform rolling backups |

**Verified by tests:** financial records archived+retained minimized after user deletion (no identifying columns); 90-day notification cleanup deletes old, keeps recent; 12-month waitlist cleanup deletes old leads.

## 6. Outstanding Info
- **"Last updated" date:** Set to December 18, 2026 on the Privacy Policy page. Adjust if a different canonical date is preferred.

## 7. Google OAuth Verification Readiness
- `https://joingenv.com` → HTTP 200 ✓
- `https://joingenv.com/privacy-policy` → HTTP 200 ✓
- `https://joingenv.com/terms` → HTTP 200 ✓
All three are accessible to Google's verification team without an account.
