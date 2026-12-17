# GEN V — Waitlist Pay-Now Flow & Activity Freeze (January Launch Hold)

**Status: Complete, committed, pushed, and deployed to Vercel production (live-verified).**

- Commit: `9b57a9d98b11049e59a63f0b974f758d86f1d3c7`
- Deployment: `dpl_z9BaxAx1vmkL8KsNdCq4WiXwnWJk` — **READY / PROMOTED**
- Production URL: `gen-v-nine.vercel.app` (aliases `joingenv.com`, `www.joingenv.com`)
- Tests: baseline E2E **25/25**, email E2E **27/27**

---

## 1. What was built

### Waitlist pay-now / skip choice
After the waitlist fields (name, email, WhatsApp number, "how did you hear about us"),
the form now presents a payment-option section headed **"Be among the first 50 to
make payment"** with two buttons:

1. **Make payment now & create account** — saves the waitlist details, then launches
   Google OAuth account creation. The user continues to the onboarding/payment flow.
2. **Skip payment & join waitlist** — saves the waitlist details and sends the
   waitlist confirmation email (existing behavior).

The header cap (50) is configurable via the `early_access_payment_limit` system
setting, and the section shows a live count of spots taken / remaining
(`earlyAccessSpotsTaken`, `earlyAccessSpotsRemaining`), sourced from approved
payment submissions.

### Waitlist details always saved + linked to the account
- **All** waitlist submissions are saved (both SKIP and PAY_NOW) with a new
  `payment_intent` column (`SKIP` | `PAY_NOW`).
- When a PAY_NOW user creates a Google OAuth account with the matching email, the
  waitlist submission is **linked** (`linked_user_id`) and the profile is
  **pre-filled** from the saved waitlist details (name + encrypted WhatsApp number)
  so the user doesn't re-type them.
- If a user first skips and later chooses pay-now with the same email, the existing
  entry is upgraded to `PAY_NOW`.

### Email routing
- **Skip payment** → waitlist confirmation email (existing `WAITLIST_CONFIRMATION`).
- **Create account (PAY_NOW)** → two emails at onboarding completion:
  - **Payment-verification email** (`sendWelcomeAwaitingApprovalEmail`) — payment
    submitted, awaiting Founder approval.
  - **Welcome email** (new `sendAccountWelcomeEmail`, template `ACCOUNT_WELCOME`) —
    states activities (daily subscriber assignments + 360-day growth) are **fully
    operational by January**.

### Founder-controlled activity freeze (launch hold)
A new `activities_frozen` system setting (**default `true`** = frozen) lets Founders
hold all member activity until the January launch:

- **Gates assignment generation**: `generateDailyAssignmentsForMember`,
  `ensureWeeklyVideoReviewsForMember`, and the autonomous engine tick all return
  early / skip when frozen (runtime-verified: frozen → 0 assignments created,
  cycle skipped entirely; unfrozen → cycle resumes).
- **Blocks activity submissions**: the assignment engage (`/assignments/:id/engage`),
  assignment complete (`/assignments/:id/complete`), and video-logging
  (`/videos`, `/uploads/log`) endpoints return `403 ACTIVITIES_FROZEN` when frozen.
- **Toggleable from the Founders Portal**: a new "Activity Freeze (Launch Hold)"
  card with a Launch/Freeze button (endpoint `PUT /api/founders/settings` now
  accepts boolean values; verified end-to-end through the API).
- **Dashboard banner**: when frozen, an amber "GEN V Activities Are Currently On
  Hold" banner shows across the member workspace, explaining assignments will begin
  at January launch.

After account creation + onboarding, a user can sign in and see the full web app,
but no assignments or activity can run until the Founder toggles the freeze off.

---

## 2. Files changed

**Backend**
- `server/db/schema.sql` — `waitlist_submissions` gains `payment_intent` + `linked_user_id`.
- `server/db/client.ts` — `SAFE_MIGRATIONS_SQL` adds the waitlist columns + seeds
  `activities_frozen=true` and `early_access_payment_limit=50` (auto-applies on fresh DBs).
- `server/services/engine.ts` — `getSystemConfig()` exposes `activitiesFrozen` +
  `earlyAccessPaymentLimit`; new `isActivitiesFrozen()`; freeze gates in
  `generateDailyAssignmentsForMember`, `ensureWeeklyVideoReviewsForMember`,
  `runDailyAssignmentCycleForAll`, `ensureAutonomousEngineTick`.
- `server/services/emailTemplates.ts` — new `sendAccountWelcomeEmail` (`ACCOUNT_WELCOME`).
- `server/routes/waitlist.ts` — accepts `paymentIntent`; `/waitlist/options` returns
  early-access cap + live spot count; join returns `nextAction: create_account` for
  PAY_NOW; confirmation email only on SKIP.
- `server/routes/auth.ts` — on new Google account, links a matching PAY_NOW waitlist
  submission and pre-fills the profile from saved waitlist details.
- `server/routes/onboarding.ts` — Step 5 sends welcome email + (if pending)
  payment-verification email; pod/assignment activation gated behind the freeze.
- `server/routes/creator.ts` — freeze gates on assignment engage/complete + video-log endpoints.
- `server/routes/founders.ts` — `/founders/settings` accepts boolean flags.

**Frontend**
- `src/views/WaitlistView.tsx` — pay-now/skip choice, "Be among the first 50" header,
  live spot count, Google OAuth launch after PAY_NOW save.
- `src/views/FoundersPortalView.tsx` — "Activity Freeze (Launch Hold)" toggle card.
- `src/App.tsx` — amber freeze banner across the member dashboard when `activitiesFrozen`.

**Scripts** (dev/test only)
- `scripts/migrate-waitlist-payment.mjs` — idempotent DB migration (columns + flags).
- `scripts/test-freeze-gating.ts` — runtime verification of freeze gating.
- `scripts/set-founder-password.mjs` — helper to set a founder password for E2E runs.

---

## 3. Live production verification

| Check | Result |
|---|---|
| `/api/waitlist/options` | ✅ Returns referral sources + `earlyAccessPaymentLimit: 50`, 1 taken / 49 remaining |
| Waitlist SKIP | ✅ `nextAction: joined_waitlist`, confirmation email `SENT` via Resend (real message ID) |
| Waitlist PAY_NOW | ✅ `nextAction: create_account`, `paymentIntent: PAY_NOW`, email `DEFERRED` (account emails later) |
| `/api/public/overview` config | ✅ `activitiesFrozen: true`, `earlyAccessPaymentLimit: 50` |
| Page title | ✅ Loads |
| `/api/health` | ✅ `{"ok":true,"service":"GEN V",...}` |
| Freeze gating (local runtime) | ✅ Frozen → 0 assignments, cycle skipped; unfrozen → cycle resumes |
| Founder toggle (API) | ✅ `activities_frozen` flips false↔true through `PUT /api/founders/settings` |
| Baseline E2E | ✅ 25/25 |
| Email E2E | ✅ 27/27 |

---

## 4. Default state & what you control

- **`activities_frozen` defaults to `true`** — no daily assignments or member
  activity runs until you toggle it off. This is the intended January launch hold.
- To launch activities (e.g. in January): open the **Founders Portal**
  (`/founders`) → **Autonomous Engine** section → **Activity Freeze (Launch Hold)**
  → click **Launch Activities**.
- The early-access cap (50) and freeze flag are both system settings; the cap can be
  changed by updating the `early_access_payment_limit` value in the Founders Portal
  platform settings or directly in `system_settings`.
