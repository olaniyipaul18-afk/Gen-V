# PART B — Monthly Randomized Daily Assignment System
### Implementation Report

**Status: COMPLETE & DEPLOYED** (commit `4fe5633`, live on www.joingenv.com)

---

## 1. What changed

The existing Daily Assignments feature was upgraded with a **per-creator, per-monthly-cycle randomized subscriber schedule** (exactly **90** assignments per cycle) and **derived video-watching days**, while preserving the existing assignment / verification / progress architecture in full.

**New file:**
- `server/services/scheduleService.ts` — the randomization + schedule engine.

**Modified (smallest necessary change):**
- `server/services/engine.ts` — daily assignments read the schedule's day target; weekly video reviews derive video days; new `ensureMonthlyScheduleForMember` wired into the daily cycle.
- `server/routes/creator.ts` — `/dashboard` ensures a schedule and returns it + progress.
- `src/views/DailyActionsView.tsx` — monthly calendar card + schedule-aware headers.
- `server/db/schema.sql`, `server/db/sqlStrings.ts`, `server/db/client.ts` — new tables + relaxed CHECK in the startup SQL.
- `server/db/rls.sql` — RLS policies for the new tables.

**New migration:** `supabase/migrations/20261126000008_monthly_randomized_assignments.sql`
**Tests:** `test_schedule.mjs` (standalone), `test_schedule_integration.mjs` (PGlite).

The **only path** that advances actual subscriber progress (`finalizeVerifiedAssignment` → `recordGenVAcquiredSubscribers`) was **left untouched**. The schedule sets *expected* counts only.

## 2. Generation & validation

`generateSchedulePattern` (in `scheduleService.ts`):
- Partitions the **UTC calendar month** into ISO Mon–Sun weeks. A **complete week** (all 7 days inside the cycle) gets **exactly one** random off-day (target 0); partial-week boundary days stay active.
- Computes the full calendar **before** saving: every active day starts at 1, then the remaining `90 − A` unit-slots are shuffled and distributed, guaranteeing a **sum of exactly 90** with each active day **1–5**.
- `validateSchedulePattern` re-checks the whole pattern (total = 90, exactly 1 off-day per complete week, targets 0–5, off-day never a video day, video days = 2 lowest active days) before any write.
- A **canonical fingerprint** (`cycle_month|dow:target:off:video…`) is computed; `UNIQUE(cycle_month, fingerprint)` enforces cross-creator uniqueness at the database level. If a calendar already exists, `ensureMonthlySchedule` retries with a new seed (up to 12×) — **generation never fails or duplicates as creator count grows**.

## 3. Unique calendars

- Fingerprint-based canonicalization + DB-level `UNIQUE(cycle_month, fingerprint)`.
- Seeded PRNG (mulberry32 + FNV-1a hash of `userId|cycle_month|attempt`) for reproducible-but-distinct calendars.
- Verified for **≥1,200 creators**: all calendars distinct, all totaling 90.

## 4. Video-day derivation

Video days are derived **directly from the subscriber calendar** (not independently randomized):
1. Take the 6 active days (target 1–5) of each complete week.
2. Sort ascending by target.
3. Select the 2 lowest.
4. Exactly 1 video slot each; **the off-day is never eligible**.
5. **Tie for second-lowest** → randomized tie-break among tied eligible days; the chosen days + slots are saved and **immutable once saved**.

`ensureWeeklyVideoReviewsForMember` uses `getWeekVideoDays` and writes the derived day as `scheduled_day_of_week`. Partial/boundary weeks (no complete schedule week) fall back to the legacy Day 1/Day 4, preserving prior behaviour.

## 5. DB changes

- **`monthly_assignment_schedules`** — one row per creator per cycle; `UNIQUE(user_id, cycle_month)` (idempotent — never regenerates on refresh/login) + `UNIQUE(cycle_month, fingerprint)` (cross-creator uniqueness); `total_target = 90` CHECK.
- **`schedule_day_targets`** — per-day rows with `subscriber_target` (0–5 CHECK), `is_off_day`, `is_video_day`, `video_slot` (1/2); integrity CHECKs (off-day → target 0 & no video; video day → slot present); `UNIQUE(schedule_id, day_date)`.
- **Relaxed** `weekly_video_reviews.scheduled_day_of_week` CHECK from `(1,4)` → `BETWEEN 1 AND 7` (applied to live DB; existing rows stay valid). Constraint name corrected to the real auto-generated `weekly_video_reviews_scheduled_day_of_week_check`.
- **RLS**: creators read only their own schedule/day targets (`app_uid()`); founders/admins read all (`app_is_founder() OR app_is_admin()`). No user-facing insert/update — generation is server-side only. No admin/schedule-generation controls exposed to ordinary creators.

## 6. Progress tracking & YouTube verification

- **Preserved intact.** The calendar only determines *expected* daily counts. Actual progress advances **only** through verified acquisitions (`finalizeVerifiedAssignment`).
- Video completion is recorded independently in `weekly_video_reviews` and does **not** affect subscriber progress.
- `getMonthlyProgress` reports `subscriber_target` (90) vs `subscriber_verified` (from existing verification), and `videos_target` (complete_weeks × 2) vs `videos_completed`.

## 7. Tests & results

| Suite | Result |
|---|---|
| `test_schedule.mjs` (standalone invariants, no DB) | **87 passed, 0 failed** |
| `test_schedule_integration.mjs` (PGlite: persistence, RLS policies, constraints) | **25 passed, 0 failed** |

Invariants covered include: monthly total = 90; exactly 1 off-day per complete week; values 0–5; 2 video assignments per complete week; video days = 2 lowest active days with randomized tie-break; off-day never selected; subscriber & video assignments separate; uniqueness across 1,200 creators; determinism/idempotency (no regeneration on repeat); actual progress only from verified acquisitions; video completion independent of subscriber progress; historical schedules accessible; DB uniqueness + integrity constraints enforced.

**End-to-end verified** against a live-style DB: 2 creators generated distinct fingerprints, monthly sum = 90, each complete week 1 off-day / 6 active / 2 video days, video days correctly the 2 lowest (tie-break working), off-day target = 0 (engine returns early), idempotent on re-call, `getMonthlyProgress` correct.

**Server boot verified** (no startup crash — the §11 lesson): local `npm run start` boots clean; live `/api/health`, `/api/public/overview`, `/api/founders/auth/setup-status` all return **200**.

## 8. Limitations / outstanding issues

- **RLS in local PGlite is not enforcement-enforced**: PGlite runs as a superuser, which PostgreSQL exempts from RLS. Policy definitions are verified correct (both tables `relrowsecurity = true`, all 4 policies present using `app_uid()`/`app_is_founder()`/`app_is_admin()`). **Enforcement follows the identical pattern used by all existing tables and is active on the production Supabase DB** (verified: tables + RLS enabled + policies present in `dlfuckadufxxcypfjubj`). This is a local-test-environment artifact, not a production gap.
- Cycles are **UTC calendar months** (`cycle_month = 'YYYY-MM'`), matching the existing `assignments.cycle_date` convention. Partial weeks at month boundaries are handled (boundary days stay active; only complete 7-day weeks get the off-day + 2 video slots).
- Schedules are generated per-cycle by the daily assignment cycle; a new schedule is created automatically when a new monthly cycle begins, while previous calendars + completion records are preserved.
