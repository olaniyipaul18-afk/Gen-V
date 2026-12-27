import { query, withTransaction } from '../db/client.js';

/**
 * Monthly Randomized Daily Assignment System — schedule generation & persistence.
 *
 * Each creator receives exactly 90 subscriber assignments per monthly cycle.
 * The complete monthly schedule is computed and validated BEFORE saving — random
 * daily numbers are never generated independently hoping they sum to 90.
 *
 * Cycle boundaries: UTC calendar month (matches the existing `assignments.cycle_date`
 * which is `new Date().toISOString().slice(0,10)`). Timezone is used only for
 * per-day deadlines (see computeEndOfDayForTimezone), not for cycle boundaries.
 *
 * This service ONLY sets expected daily counts. Actual subscriber progress still
 * increases exclusively through verified acquisitions (finalizeVerifiedAssignment).
 */

export const MONTHLY_TOTAL_TARGET = 90;
export const MIN_DAILY_TARGET = 0; // off-day
export const MAX_DAILY_TARGET = 5;
export const VIDEO_SLOTS_PER_WEEK = 2;

export interface ScheduleDayTarget {
  day_date: string; // 'YYYY-MM-DD'
  day_of_week: number; // ISO 1=Mon .. 7=Sun
  week_number: number; // 1-based ordinal for complete weeks; 0 for partial-week boundary days
  is_complete_week_day: boolean;
  subscriber_target: number;
  is_off_day: boolean;
  is_video_day: boolean;
  video_slot: number | null;
}

export interface SchedulePattern {
  cycle_month: string;
  cycle_start: string;
  cycle_end: string;
  total_target: number;
  fingerprint: string;
  days: ScheduleDayTarget[];
}

// ----------------------------- PRNG (seeded, deterministic) ------------------

/** mulberry32 — small, fast, seedable PRNG. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic 32-bit hash of a string (FNV-1a). */
function hashString(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// ----------------------------- date helpers ---------------------------------

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function toDateStr(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** ISO day of week: 1=Mon .. 7=Sun. */
function isoDayOfWeek(dateStr: string): number {
  const d = new Date(`${dateStr}T00:00:00Z`);
  const dow = d.getUTCDay(); // 0=Sun .. 6=Sat
  return dow === 0 ? 7 : dow;
}

export interface CycleBounds {
  cycle_month: string;
  cycle_start: string;
  cycle_end: string;
}

/** UTC calendar-month bounds for a given date (defaults to now). */
export function getCycleBounds(date?: Date): CycleBounds {
  const d = date || new Date();
  const cycle_month = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
  const cycle_start = `${cycle_month}-01`;
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  const cycle_end = `${cycle_month}-${pad2(lastDay)}`;
  return { cycle_month, cycle_start, cycle_end };
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return toDateStr(d);
}

// ----------------------------- generation core -----------------------------

interface WeekGroup {
  weekStart: string; // Monday of the week
  days: string[]; // date strings in this week that fall within the cycle
  complete: boolean; // all 7 days within the cycle?
}

/** Partition the cycle's days into ISO (Mon-Sun) weeks. */
function partitionIntoWeeks(cycleStart: string, cycleEnd: string): WeekGroup[] {
  const weeks: WeekGroup[] = [];
  let current: WeekGroup | null = null;
  let cursor = cycleStart;
  while (cursor <= cycleEnd) {
    const dow = isoDayOfWeek(cursor);
    if (dow === 1 || !current) {
      // Monday (or first day) starts a new week group.
      if (current) weeks.push(current);
      current = { weekStart: cursor, days: [], complete: false };
    }
    current.days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  if (current) weeks.push(current);

  // A week is "complete" if it has all 7 days within the cycle.
  for (const w of weeks) {
    w.complete = w.days.length === 7;
  }
  return weeks;
}

/**
 * Generate a complete, validated monthly schedule pattern totaling exactly 90.
 * Pure function — no DB access — so it is fully unit-testable.
 *
 * @param cycleBounds  UTC calendar-month bounds.
 * @param seed         seed for the PRNG (derived from user + cycle + attempt).
 */
export function generateSchedulePattern(
  cycleBounds: CycleBounds,
  seed: number
): SchedulePattern {
  const rand = mulberry32(seed);
  const weeks = partitionIntoWeeks(cycleBounds.cycle_start, cycleBounds.cycle_end);

  // Step 1: build day records with off-day assignment per complete week.
  const dayRecords: ScheduleDayTarget[] = [];
  const activeDays: ScheduleDayTarget[] = [];

  for (let wi = 0; wi < weeks.length; wi++) {
    const week = weeks[wi];
    const isComplete = week.complete;

    if (isComplete) {
      // Exactly one off-day, chosen uniformly at random among the 7 days.
      const offIndex = Math.floor(rand() * 7);
      for (let di = 0; di < 7; di++) {
        const dateStr = week.days[di];
        const isOff = di === offIndex;
        const rec: ScheduleDayTarget = {
          day_date: dateStr,
          day_of_week: isoDayOfWeek(dateStr),
          week_number: 0, // assigned below
          is_complete_week_day: true,
          subscriber_target: isOff ? 0 : 1, // provisional; distributed later
          is_off_day: isOff,
          is_video_day: false,
          video_slot: null,
        };
        dayRecords.push(rec);
        if (!isOff) activeDays.push(rec);
      }
    } else {
      // Partial-week boundary days: active only (no off-day), week_number 0.
      for (const dateStr of week.days) {
        const rec: ScheduleDayTarget = {
          day_date: dateStr,
          day_of_week: isoDayOfWeek(dateStr),
          week_number: 0,
          is_complete_week_day: false,
          subscriber_target: 1, // provisional
          is_off_day: false,
          is_video_day: false,
          video_slot: null,
        };
        dayRecords.push(rec);
        activeDays.push(rec);
      }
    }
  }

  // Re-number complete weeks sequentially (1-based) over complete-week records.
  // A complete week always begins on a Monday (day_of_week === 1).
  let cw = 0;
  for (const rec of dayRecords) {
    if (rec.is_complete_week_day && rec.day_of_week === 1) {
      cw++;
    }
    if (rec.is_complete_week_day) {
      rec.week_number = cw;
    }
  }

  // Step 2: distribute the monthly total (90) across active days.
  // Each active day starts at 1; we distribute R = 90 - A "extra" units, each day
  // able to absorb up to 4 more (max target 5). Choosing R of the 4*A slots at random
  // guarantees sum == 90 exactly, with each target in [1,5].
  const A = activeDays.length;
  const total = MONTHLY_TOTAL_TARGET;
  if (A === 0 || total < A || total > MAX_DAILY_TARGET * A) {
    throw new Error(
      `Cannot generate schedule: active days ${A} cannot sum to ${total} within [1,${MAX_DAILY_TARGET}].`
    );
  }
  const remainder = total - A; // units to distribute

  // Build a flat list of (dayIndex, slotIndex) pairs, shuffle, take first `remainder`.
  const slots: Array<{ dayIdx: number }> = [];
  for (let d = 0; d < A; d++) {
    for (let s = 0; s < 4; s++) slots.push({ dayIdx: d });
  }
  // Fisher-Yates shuffle using the seeded PRNG.
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  const extras = new Array(A).fill(0);
  for (let k = 0; k < remainder; k++) {
    extras[slots[k].dayIdx]++;
  }
  for (let d = 0; d < A; d++) {
    activeDays[d].subscriber_target = 1 + extras[d];
  }

  // Step 3: derive video days per complete week from the 2 lowest active days.
  // Group complete-week active days by week_number.
  const completeWeeks = new Map<number, ScheduleDayTarget[]>();
  for (const rec of dayRecords) {
    if (rec.is_complete_week_day && !rec.is_off_day) {
      const arr = completeWeeks.get(rec.week_number) || [];
      arr.push(rec);
      completeWeeks.set(rec.week_number, arr);
    }
  }
  for (const [, arr] of completeWeeks) {
    // Sort ascending by target; tie-break by random value for the second-lowest.
    const tiebreak = new Map<string, number>();
    for (const rec of arr) tiebreak.set(rec.day_date, rand());
    const sorted = [...arr].sort((a, b) => {
      if (a.subscriber_target !== b.subscriber_target) {
        return a.subscriber_target - b.subscriber_target;
      }
      return (tiebreak.get(a.day_date) ?? 0) - (tiebreak.get(b.day_date) ?? 0);
    });
    // The off-day is never in `arr` (active only), so it can never be selected.
    const chosen = sorted.slice(0, VIDEO_SLOTS_PER_WEEK);
    chosen[0].is_video_day = true;
    chosen[0].video_slot = 1;
    if (chosen[1]) {
      chosen[1].is_video_day = true;
      chosen[1].video_slot = 2;
    }
  }

  // Step 4: canonical fingerprint (chronological per-day tuple).
  const fingerprint = [
    cycleBounds.cycle_month,
    ...dayRecords.map(
      (d) =>
        `${d.day_of_week}:${d.subscriber_target}:${d.is_off_day ? 1 : 0}:${
          d.is_video_day ? d.video_slot : 0
        }`
    ),
  ].join('|');

  const pattern: SchedulePattern = {
    cycle_month: cycleBounds.cycle_month,
    cycle_start: cycleBounds.cycle_start,
    cycle_end: cycleBounds.cycle_end,
    total_target: total,
    fingerprint,
    days: dayRecords,
  };

  // Step 5: validate the COMPLETE schedule before returning.
  if (!validateSchedulePattern(pattern)) {
    throw new Error('Generated schedule failed validation — not saved.');
  }
  return pattern;
}

// ----------------------------- validation ----------------------------------

/**
 * Validate a complete schedule pattern against all hard invariants.
 * Returns true only if every rule holds.
 */
export function validateSchedulePattern(pattern: SchedulePattern): boolean {
  if (pattern.total_target !== MONTHLY_TOTAL_TARGET) return false;

  // Total sums to exactly 90.
  const total = pattern.days.reduce((s, d) => s + d.subscriber_target, 0);
  if (total !== MONTHLY_TOTAL_TARGET) { return false; }

  // Every day present, values in [0,5], dates within cycle, chronological.
  let prev = '';
  for (const d of pattern.days) {
    if (d.subscriber_target < MIN_DAILY_TARGET || d.subscriber_target > MAX_DAILY_TARGET) { return false; }
    if (d.day_date < pattern.cycle_start || d.day_date > pattern.cycle_end) return false;
    if (prev && d.day_date <= prev) return false;
    prev = d.day_date;
    if (d.is_off_day && d.subscriber_target !== 0) { return false; }
    if (!d.is_off_day && (d.subscriber_target < 1 || d.subscriber_target > MAX_DAILY_TARGET)) { return false; }
    if (d.is_off_day && d.is_video_day) { return false; } // off-day never a video day
    if (d.is_video_day && (d.video_slot === null || (d.video_slot !== 1 && d.video_slot !== 2))) { return false; }
    if (!d.is_video_day && d.video_slot !== null) { return false; }
  }

  // Group complete-week days by week_number.
  const weeks = new Map<number, ScheduleDayTarget[]>();
  for (const d of pattern.days) {
    if (d.is_complete_week_day) {
      const arr = weeks.get(d.week_number) || [];
      arr.push(d);
      weeks.set(d.week_number, arr);
    }
  }

  for (const [, arr] of weeks) {
    if (arr.length !== 7) { return false; } // a complete week must have 7 days
    const offDays = arr.filter((d) => d.is_off_day);
    if (offDays.length !== 1) { return false; } // exactly one off-day per complete week
    const active = arr.filter((d) => !d.is_off_day);
    if (active.length !== 6) { return false; }
    for (const a of active) {
      if (a.subscriber_target < 1 || a.subscriber_target > MAX_DAILY_TARGET) return false;
    }
    // Exactly 2 video days, on active days, derived from the 2 lowest targets.
    const videoDays = arr.filter((d) => d.is_video_day);
    if (videoDays.length !== VIDEO_SLOTS_PER_WEEK) { return false; }
    if (videoDays.some((d) => d.is_off_day)) { return false; }

    // The 2 video days must be the 2 lowest subscriber-target active days. When
    // multiple days tie for the 2nd-lowest value, a randomized tie-break is used,
    // so any of the tied days is valid. Build the set of legitimately-selectable
    // video days accordingly.
    const sortedActive = [...active].sort((a, b) => a.subscriber_target - b.subscriber_target);
    const v1 = sortedActive[0].subscriber_target;
    const v1Days = active.filter((d) => d.subscriber_target === v1);
    let validVideoDates: Set<string>;
    if (v1Days.length >= VIDEO_SLOTS_PER_WEEK) {
      // Both video days come from the minimum-target group.
      validVideoDates = new Set(v1Days.map((d) => d.day_date));
    } else {
      // Exactly one day has the minimum; the 2nd video day comes from the
      // 2nd-lowest target group (with randomized tie-break among its members).
      const v2 = sortedActive[1].subscriber_target;
      validVideoDates = new Set(
        active.filter((d) => d.subscriber_target === v1 || d.subscriber_target === v2).map((d) => d.day_date)
      );
      // The unique minimum-target day must be one of the video days.
      if (!videoDays.some((v) => v.day_date === v1Days[0].day_date)) {
        return false;
      }
    }
    for (const v of videoDays) {
      if (!validVideoDates.has(v.day_date)) { return false; } // video day must be one of the 2 lowest
    }
  }

  return true;
}

// ----------------------------- persistence ---------------------------------

export interface PersistedSchedule {
  id: string;
  user_id: string;
  cycle_month: string;
  cycle_start: string;
  cycle_end: string;
  total_target: number;
  fingerprint: string;
  days: ScheduleDayTarget[];
}

/**
 * Ensure a creator has a schedule for the current cycle. Generates + persists one
 * only if none exists for (user_id, cycle_month). Never regenerates an existing
 * schedule (no regeneration on refresh / logout / login / page revisit).
 *
 * Fingerprint uniqueness across creators is enforced at the DB level
 * (UNIQUE(cycle_month, fingerprint)); on collision, a fresh seed is used and the
 * schedule regenerated. The seed space is enormous, so this never fails in practice.
 */
export async function ensureMonthlySchedule(
  userId: string,
  cycleBounds?: CycleBounds
): Promise<PersistedSchedule> {
  const bounds = cycleBounds || (await getCycleBounds());

  const existing = await query<{ id: string }>(
    `SELECT id FROM monthly_assignment_schedules
     WHERE user_id = $1 AND cycle_month = $2`,
    [userId, bounds.cycle_month]
  );
  if (existing.rows.length > 0) {
    return (await getMonthlySchedule(userId, bounds.cycle_month))!;
  }

  // Generate with a user+cycle-scoped seed; retry on fingerprint collision.
  const maxAttempts = 12;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const seed = hashString(`${userId}|${bounds.cycle_month}|${attempt}`);
    const pattern = generateSchedulePattern(bounds, seed);

    try {
      return await withTransaction(async (tx) => {
        const schedRes = await tx<{ id: string }>(
          `INSERT INTO monthly_assignment_schedules
             (user_id, cycle_month, cycle_start, cycle_end, total_target, fingerprint)
           VALUES ($1, $2, $3::date, $4::date, $5, $6)
           RETURNING id`,
          [userId, bounds.cycle_month, bounds.cycle_start, bounds.cycle_end, pattern.total_target, pattern.fingerprint]
        );
        const scheduleId = schedRes.rows[0].id;
        for (const d of pattern.days) {
          await tx(
            `INSERT INTO schedule_day_targets
               (schedule_id, day_date, day_of_week, week_number, is_complete_week_day,
                subscriber_target, is_off_day, is_video_day, video_slot)
             VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8, $9)`,
            [
              scheduleId,
              d.day_date,
              d.day_of_week,
              d.week_number,
              d.is_complete_week_day,
              d.subscriber_target,
              d.is_off_day,
              d.is_video_day,
              d.video_slot,
            ]
          );
        }
        return {
          id: scheduleId,
          user_id: userId,
          cycle_month: bounds.cycle_month,
          cycle_start: bounds.cycle_start,
          cycle_end: bounds.cycle_end,
          total_target: pattern.total_target,
          fingerprint: pattern.fingerprint,
          days: pattern.days,
        };
      });
    } catch (err: any) {
      // Unique violation on (cycle_month, fingerprint) → another creator has this
      // exact calendar. Regenerate with a new seed.
      const msg = String(err?.message || '');
      if (msg.includes('fingerprint') && attempt < maxAttempts - 1) {
        continue;
      }
      throw err;
    }
  }
  throw new Error('Failed to generate a unique monthly schedule after repeated attempts.');
}

/** Fetch a creator's schedule for a given cycle (defaults to current). */
export async function getMonthlySchedule(
  userId: string,
  cycleMonth?: string
): Promise<PersistedSchedule | null> {
  const bounds = cycleMonth
    ? { cycle_month: cycleMonth, cycle_start: '', cycle_end: '' }
    : getCycleBounds();
  const month = cycleMonth || bounds.cycle_month;

  const schedRes = await query<{
    id: string;
    cycle_month: string;
    cycle_start: string;
    cycle_end: string;
    total_target: number;
    fingerprint: string;
  }>(
    `SELECT id, cycle_month, cycle_start::text, cycle_end::text, total_target, fingerprint
     FROM monthly_assignment_schedules
     WHERE user_id = $1 AND cycle_month = $2`,
    [userId, month]
  );
  if (schedRes.rows.length === 0) return null;

  const sched = schedRes.rows[0];
  const daysRes = await query<{
    day_date: string;
    day_of_week: number;
    week_number: number;
    is_complete_week_day: boolean;
    subscriber_target: number;
    is_off_day: boolean;
    is_video_day: boolean;
    video_slot: number | null;
  }>(
    `SELECT day_date::text, day_of_week, week_number, is_complete_week_day,
            subscriber_target, is_off_day, is_video_day, video_slot
     FROM schedule_day_targets
     WHERE schedule_id = $1
     ORDER BY day_date ASC`,
    [sched.id]
  );

  return {
    id: sched.id,
    user_id: userId,
    cycle_month: sched.cycle_month,
    cycle_start: sched.cycle_start,
    cycle_end: sched.cycle_end,
    total_target: sched.total_target,
    fingerprint: sched.fingerprint,
    days: daysRes.rows.map((d) => ({
      day_date: d.day_date,
      day_of_week: Number(d.day_of_week),
      week_number: Number(d.week_number),
      is_complete_week_day: Boolean(d.is_complete_week_day),
      subscriber_target: Number(d.subscriber_target),
      is_off_day: Boolean(d.is_off_day),
      is_video_day: Boolean(d.is_video_day),
      video_slot: d.video_slot === null ? null : Number(d.video_slot),
    })),
  };
}

/**
 * Get the expected subscriber target for a specific day (for the assignment engine).
 * Returns null if no schedule exists yet for the cycle.
 */
export async function getDaySubscriberTarget(
  userId: string,
  dateStr: string
): Promise<number | null> {
  const bounds = getCycleBounds(new Date(`${dateStr}T00:00:00Z`));
  const res = await query<{ subscriber_target: number }>(
    `SELECT d.subscriber_target
     FROM schedule_day_targets d
     JOIN monthly_assignment_schedules s ON s.id = d.schedule_id
     WHERE s.user_id = $1 AND s.cycle_month = $2 AND d.day_date = $3::date`,
    [userId, bounds.cycle_month, dateStr]
  );
  if (res.rows.length === 0) return null;
  return Number(res.rows[0].subscriber_target);
}

/**
 * Get the 2 video-watching days for a complete week (week_start = Monday).
 * Returns null if the week is not a complete week within the creator's current
 * cycle schedule (e.g. a boundary/partial week, or no schedule yet).
 */
export async function getWeekVideoDays(
  userId: string,
  weekStart: string
): Promise<{ day_of_week: number; video_slot: number }[] | null> {
  const bounds = getCycleBounds(new Date(`${weekStart}T00:00:00Z`));
  const res = await query<{ day_of_week: number; video_slot: number }>(
    `SELECT d.day_of_week, d.video_slot
     FROM schedule_day_targets d
     JOIN monthly_assignment_schedules s ON s.id = d.schedule_id
     WHERE s.user_id = $1 AND s.cycle_month = $2
       AND d.is_complete_week_day = TRUE
       AND d.is_video_day = TRUE
       AND d.day_date >= $3::date AND d.day_date <= ($3::date + INTERVAL '6 days')
     ORDER BY d.video_slot ASC`,
    [userId, bounds.cycle_month, weekStart]
  );
  if (res.rows.length === 0) return null;
  return res.rows.map((r) => ({ day_of_week: Number(r.day_of_week), video_slot: Number(r.video_slot) }));
}

/**
 * Get the subscriber targets for all days of a complete week (week_start = Monday),
 * for weekly totals / progress display.
 */
export async function getWeekDayTargets(
  userId: string,
  weekStart: string
): Promise<ScheduleDayTarget[]> {
  const bounds = getCycleBounds(new Date(`${weekStart}T00:00:00Z`));
  const res = await query<{
    day_date: string;
    day_of_week: number;
    week_number: number;
    is_complete_week_day: boolean;
    subscriber_target: number;
    is_off_day: boolean;
    is_video_day: boolean;
    video_slot: number | null;
  }>(
    `SELECT d.day_date::text, d.day_of_week, d.week_number, d.is_complete_week_day,
            d.subscriber_target, d.is_off_day, d.is_video_day, d.video_slot
     FROM schedule_day_targets d
     JOIN monthly_assignment_schedules s ON s.id = d.schedule_id
     WHERE s.user_id = $1 AND s.cycle_month = $2
       AND d.day_date >= $3::date AND d.day_date <= ($3::date + INTERVAL '6 days')
     ORDER BY d.day_date ASC`,
    [userId, bounds.cycle_month, weekStart]
  );
  return res.rows.map((d) => ({
    day_date: d.day_date,
    day_of_week: Number(d.day_of_week),
    week_number: Number(d.week_number),
    is_complete_week_day: Boolean(d.is_complete_week_day),
    subscriber_target: Number(d.subscriber_target),
    is_off_day: Boolean(d.is_off_day),
    is_video_day: Boolean(d.is_video_day),
    video_slot: d.video_slot === null ? null : Number(d.video_slot),
  }));
}

export interface MonthlyProgress {
  cycle_month: string;
  subscriber_target: number;
  subscriber_verified: number;
  complete_weeks: number;
  videos_target: number;
  videos_completed: number;
}

/**
 * Compute monthly completion progress for the calendar UI.
 * Subscriber progress counts ONLY verified acquisitions (existing verification
 * logic) — the schedule's expected targets never auto-increase actual progress.
 * Video progress counts independently completed weekly video reviews.
 */
export async function getMonthlyProgress(
  userId: string,
  cycleMonth?: string
): Promise<MonthlyProgress | null> {
  const bounds = getCycleBounds();
  const month = cycleMonth || bounds.cycle_month;

  const schedRes = await query<{ cycle_start: string; cycle_end: string; total_target: number; complete_weeks: number }>(
    `SELECT s.cycle_start::text, s.cycle_end::text, s.total_target,
            (SELECT COUNT(DISTINCT d.week_number) FROM schedule_day_targets d
              WHERE d.schedule_id = s.id AND d.is_complete_week_day = TRUE AND d.week_number > 0) AS complete_weeks
     FROM monthly_assignment_schedules s
     WHERE s.user_id = $1 AND s.cycle_month = $2`,
    [userId, month]
  );
  if (schedRes.rows.length === 0) return null;
  const sched = schedRes.rows[0];
  const completeWeeks = Number(sched.complete_weeks || 0);

  const subRes = await query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM assignments
     WHERE subscriber_user_id = $1
       AND cycle_date >= $2::date AND cycle_date <= $3::date
       AND status = 'VERIFIED'`,
    [userId, sched.cycle_start, sched.cycle_end]
  );

  const vidRes = await query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM weekly_video_reviews
     WHERE reviewer_user_id = $1
       AND week_start >= $2::date AND week_start <= $3::date
       AND status = 'COMPLETED'`,
    [userId, sched.cycle_start, sched.cycle_end]
  );

  return {
    cycle_month: month,
    subscriber_target: Number(sched.total_target),
    subscriber_verified: subRes.rows[0]?.cnt || 0,
    complete_weeks: completeWeeks,
    videos_target: completeWeeks * VIDEO_SLOTS_PER_WEEK,
    videos_completed: vidRes.rows[0]?.cnt || 0,
  };
}
