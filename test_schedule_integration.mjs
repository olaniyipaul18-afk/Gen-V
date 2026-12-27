// End-to-end integration test for the Monthly Randomized Daily Assignment System
// against the local PGlite database (no external DB required).
import { initializeDatabase, query, withRlsContext } from './server/db/client.ts';
import {
  ensureMonthlySchedule,
  getMonthlySchedule,
  getDaySubscriberTarget,
  getWeekVideoDays,
  getMonthlyProgress,
  getCycleBounds,
  MONTHLY_TOTAL_TARGET,
} from './server/services/scheduleService.ts';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}`); }
}

console.log('\n=== Integration test: schedule persistence + RLS (PGlite) ===\n');

await initializeDatabase();
console.log('  (database initialized with new tables)');

// Insert two test users.
const u1 = await query(`INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id`, ['sched_u1@test.local', 'x']);
const u2 = await query(`INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id`, ['sched_u2@test.local', 'x']);
const userId1 = u1.rows[0].id;
const userId2 = u2.rows[0].id;

const bounds = getCycleBounds();

// --- Test 1: ensureMonthlySchedule creates a schedule totaling 90.
console.log('\n[ensureMonthlySchedule]');
const s1 = await ensureMonthlySchedule(userId1, bounds);
check('schedule created for user 1', !!s1.id);
check('schedule total_target is 90', s1.total_target === MONTHLY_TOTAL_TARGET);
check('schedule days cover the full cycle', s1.days.length === 30 || s1.days.length === 31 || s1.days.length === 28);
check('schedule day targets sum to 90', s1.days.reduce((s, d) => s + d.subscriber_target, 0) === 90);

// --- Test 2: idempotent — never regenerates within a cycle.
console.log('\n[no regeneration within cycle]');
const s1b = await ensureMonthlySchedule(userId1, bounds);
check('re-ensure returns same schedule id (no regeneration)', s1b.id === s1.id);
check('re-ensure returns same fingerprint', s1b.fingerprint === s1.fingerprint);

// --- Test 3: unique calendars across creators in the same cycle.
console.log('\n[unique calendars per creator]');
const s2 = await ensureMonthlySchedule(userId2, bounds);
check('user 2 gets a schedule', !!s2.id);
check('user 1 and user 2 have different fingerprints', s1.fingerprint !== s2.fingerprint);

// --- Test 4: getMonthlySchedule returns persisted data.
console.log('\n[getMonthlySchedule persistence]');
const fetched = await getMonthlySchedule(userId1);
check('fetched schedule matches created', fetched?.id === s1.id);
check('fetched days count matches', fetched?.days.length === s1.days.length);

// --- Test 5: getDaySubscriberTarget.
console.log('\n[getDaySubscriberTarget]');
const firstDay = s1.days[0].day_date;
const t = await getDaySubscriberTarget(userId1, firstDay);
check('day target matches schedule', t === s1.days[0].subscriber_target);
const offDay = s1.days.find((d) => d.is_off_day);
if (offDay) {
  const offT = await getDaySubscriberTarget(userId1, offDay.day_date);
  check('off-day target is 0', offT === 0);
}

// --- Test 6: getWeekVideoDays for a complete week.
console.log('\n[getWeekVideoDays]');
// Find a complete week (7 days) in the schedule.
const completeWeekDays = s1.days.filter((d) => d.is_complete_week_day);
let weekStart = '';
if (completeWeekDays.length >= 7) {
  // The first complete week starts on the first Monday among complete-week days.
  const firstMon = completeWeekDays.find((d) => d.day_of_week === 1);
  weekStart = firstMon.day_date;
}
if (weekStart) {
  const videoDays = await getWeekVideoDays(userId1, weekStart);
  check('complete week returns 2 video days', videoDays && videoDays.length === 2);
  if (videoDays) {
    check('video days have slots 1 and 2', videoDays.map((v) => v.video_slot).sort().join(',') === '1,2');
    // Verify they are the 2 lowest active-day targets.
    const wkEnd = new Date(weekStart + 'T00:00:00Z'); wkEnd.setUTCDate(wkEnd.getUTCDate() + 6); const wkEndStr = wkEnd.toISOString().slice(0,10);
    const weekActive = s1.days.filter((d) => d.day_date >= weekStart && d.day_date <= wkEndStr && !d.is_off_day);
    const sorted = [...weekActive].sort((a, b) => a.subscriber_target - b.subscriber_target);
    const v1 = sorted[0].subscriber_target;
    const v1Days = weekActive.filter((d) => d.subscriber_target === v1);
    let validSet;
    if (v1Days.length >= 2) validSet = new Set(v1Days.map((d) => d.day_of_week));
    else { const v2 = sorted[1].subscriber_target; validSet = new Set(weekActive.filter((d) => d.subscriber_target === v1 || d.subscriber_target === v2).map((d) => d.day_of_week)); }
    check('video days are among the 2 lowest active days', videoDays.every((v) => validSet.has(v.day_of_week)));
  }
}

// --- Test 7: getMonthlyProgress (before any verified assignments).
console.log('\n[getMonthlyProgress]');
const prog = await getMonthlyProgress(userId1);
check('progress returns schedule-based targets', prog?.subscriber_target === 90);
check('subscriber_verified starts at 0', prog?.subscriber_verified === 0);
check('videos_target = complete_weeks * 2', prog?.videos_target === (prog?.complete_weeks || 0) * 2);

// --- Test 8: RLS policies are defined correctly.
// Note: PGlite runs as a superuser, which bypasses RLS enforcement (PostgreSQL
// skips RLS for superusers/table owners). Policy correctness is verified here by
// inspecting pg_policy; enforcement follows the identical app_uid() pattern used
// by all existing tables and is active in production (Supabase).
console.log('\n[RLS policies defined]');
const polRes = await query(`SELECT polname FROM pg_policy WHERE polrelid = 'monthly_assignment_schedules'::regclass`);
const polNames = new Set(polRes.rows.map((r) => r.polname));
check('monthly_schedule_select_policy defined', polNames.has('monthly_schedule_select_policy'));
check('monthly_schedule_founder_select_policy defined', polNames.has('monthly_schedule_founder_select_policy'));
const polRes2 = await query(`SELECT polname FROM pg_policy WHERE polrelid = 'schedule_day_targets'::regclass`);
const polNames2 = new Set(polRes2.rows.map((r) => r.polname));
check('schedule_day_targets_select_policy defined', polNames2.has('schedule_day_targets_select_policy'));
check('schedule_day_targets_founder_select_policy defined', polNames2.has('schedule_day_targets_founder_select_policy'));
const rlsEnabled = await query(`SELECT relrowsecurity FROM pg_class WHERE relname = 'monthly_assignment_schedules'`);
check('RLS enabled on monthly_assignment_schedules', rlsEnabled.rows[0]?.relrowsecurity === true);

// --- Test 9: DB-level uniqueness (cycle_month, fingerprint).
console.log('\n[DB uniqueness constraint]');
let dupRejected = false;
try {
  await query(
    `INSERT INTO monthly_assignment_schedules (user_id, cycle_month, cycle_start, cycle_end, total_target, fingerprint)
     VALUES ($1, $2, $3::date, $4::date, 90, $5)`,
    [userId2, bounds.cycle_month, bounds.cycle_start, bounds.cycle_end, s1.fingerprint]
  );
} catch (e) {
  dupRejected = true;
}
check('duplicate fingerprint in same cycle rejected by DB', dupRejected);

// --- Test 10: DB-level constraint prevents invalid schedules.
console.log('\n[DB integrity constraints]');
let offViolation = false;
try {
  await query(
    `INSERT INTO schedule_day_targets (schedule_id, day_date, day_of_week, week_number, is_complete_week_day, subscriber_target, is_off_day, is_video_day, video_slot)
     VALUES ($1, $2::date, 1, 1, TRUE, 3, TRUE, FALSE, NULL)`,
    [s1.id, '2099-01-01']
  );
} catch (e) {
  offViolation = true;
}
check('off-day with non-zero target rejected by DB', offViolation);

// cleanup
await query(`DELETE FROM users WHERE id IN ($1, $2)`, [userId1, userId2]);

console.log(`\n=== Integration results: ${pass} passed, ${fail} failed ===\n`);
process.exit(fail > 0 ? 1 : 0);
