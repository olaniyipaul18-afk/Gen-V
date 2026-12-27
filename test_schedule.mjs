// Standalone invariant tests for the Monthly Randomized Daily Assignment System.
// Exercises the pure generation/validation logic (no DB required).
import {
  generateSchedulePattern,
  validateSchedulePattern,
  getCycleBounds,
  MONTHLY_TOTAL_TARGET,
  MAX_DAILY_TARGET,
  VIDEO_SLOTS_PER_WEEK,
} from './server/services/scheduleService.ts';

function hashString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}`); }
}

// Test across several months (28, 30, 31 days; various week alignments).
const testMonths = [
  '2026-02', // 28 days
  '2026-04', // 30 days
  '2026-05', // 31 days
  '2026-06', // 30 days
  '2026-07', // 31 days
  '2026-08', // 31 days
  '2026-11', // 30 days
  '2026-12', // 31 days
];

console.log('\n=== Monthly Randomized Daily Assignment — invariant tests ===\n');

for (const month of testMonths) {
  const [y, m] = month.split('-').map(Number);
  const bounds = {
    cycle_month: month,
    cycle_start: `${month}-01`,
    cycle_end: `${month}-${new Date(Date.UTC(y, m, 0)).getUTCDate()}`,
  };
  const pattern = generateSchedulePattern(bounds, hashString(`user-a|${month}|0`));

  console.log(`\n[${month}] (${bounds.cycle_end < bounds.cycle_start ? 'ERR' : 'ok'}) days=${pattern.days.length}`);

  // 1. Monthly total is exactly 90.
  check('monthly total is exactly 90', pattern.total_target === 90 &&
    pattern.days.reduce((s, d) => s + d.subscriber_target, 0) === 90);

  // 2. validateSchedulePattern returns true.
  check('validateSchedulePattern passes', validateSchedulePattern(pattern));

  // 3. Every complete week has exactly 1 off-day.
  // 4. Every complete week's other 6 days are in [1,5].
  // 5. No complete week has >1 off-day (covered by 3).
  // 6. Only values 0-5 permitted.
  const weeks = new Map();
  for (const d of pattern.days) {
    if (d.is_complete_week_day) {
      const arr = weeks.get(d.week_number) || [];
      arr.push(d);
      weeks.set(d.week_number, arr);
    }
  }
  let allWeeksOk = true, allValsOk = true, allOffOk = true;
  for (const [, arr] of weeks) {
    const offCount = arr.filter((d) => d.is_off_day).length;
    if (offCount !== 1) allOffOk = false;
    for (const d of arr) {
      if (d.subscriber_target < 0 || d.subscriber_target > MAX_DAILY_TARGET) allValsOk = false;
    }
    const active = arr.filter((d) => !d.is_off_day);
    if (active.length !== 6) allWeeksOk = false;
    for (const a of active) {
      if (a.subscriber_target < 1 || a.subscriber_target > MAX_DAILY_TARGET) allWeeksOk = false;
    }
  }
  check('every complete week has exactly 1 off-day', allOffOk);
  check('every complete week has 6 active days in [1,5]', allWeeksOk);
  check('all daily values in [0,5]', allValsOk);

  // 7. Every complete week has exactly 2 video assignments.
  // 8. Video days = the 2 lowest active-day targets.
  // 9. Off-day is never a video day.
  // 10. Each video day has a valid slot (1 or 2).
  let videoCountOk = true, videoDerivedOk = true, offNeverVideo = true, slotOk = true;
  for (const [, arr] of weeks) {
    const videoDays = arr.filter((d) => d.is_video_day);
    if (videoDays.length !== VIDEO_SLOTS_PER_WEEK) videoCountOk = false;
    if (videoDays.some((d) => d.is_off_day)) offNeverVideo = false;
    for (const v of videoDays) {
      if (v.video_slot !== 1 && v.video_slot !== 2) slotOk = false;
    }
    const active = arr.filter((d) => !d.is_off_day).sort((a, b) => a.subscriber_target - b.subscriber_target);
    const v1 = active[0].subscriber_target;
    const v1Days = active.filter((d) => d.subscriber_target === v1);
    let validSet;
    if (v1Days.length >= VIDEO_SLOTS_PER_WEEK) {
      validSet = new Set(v1Days.map((d) => d.day_date));
    } else {
      const v2 = active[1].subscriber_target;
      validSet = new Set(active.filter((d) => d.subscriber_target === v1 || d.subscriber_target === v2).map((d) => d.day_date));
      if (!videoDays.some((v) => v.day_date === v1Days[0].day_date)) videoDerivedOk = false;
    }
    for (const v of videoDays) {
      if (!validSet.has(v.day_date)) videoDerivedOk = false;
    }
  }
  check('every complete week has exactly 2 video assignments', videoCountOk);
  check('video days are the 2 lowest active-day targets', videoDerivedOk);
  check('off-day is never a video day', offNeverVideo);
  check('each video day has a valid slot (1 or 2)', slotOk);

  // 11. Video assignments are additional (don't replace subscriber assignments):
  //     video days still carry their subscriber target (1-5).
  let videoAdditionalOk = true;
  for (const [, arr] of weeks) {
    for (const v of arr.filter((d) => d.is_video_day)) {
      if (v.subscriber_target < 1 || v.subscriber_target > MAX_DAILY_TARGET) videoAdditionalOk = false;
    }
  }
  check('video days are additional (still carry subscriber target 1-5)', videoAdditionalOk);
}

// 12. Different creators get unique calendars in the same cycle (fingerprint uniqueness).
console.log('\n[Uniqueness across ≥1200 creators]');
{
  const bounds = getCycleBounds(new Date('2026-11-15T00:00:00Z'));
  const fingerprints = new Set();
  let uniqueCount = 0;
  const N = 1200;
  for (let i = 0; i < N; i++) {
    const uid = `creator-${i}-${Math.random().toString(36).slice(2)}`;
    const p = generateSchedulePattern(bounds, hashString(`${uid}|${bounds.cycle_month}|0`));
    if (!fingerprints.has(p.fingerprint)) {
      fingerprints.add(p.fingerprint);
      uniqueCount++;
    }
  }
  check(`all ${N} creators get unique calendars (${uniqueCount}/${N} unique)`, uniqueCount === N);
  check('fingerprint space supports ≥1200 without duplicates', uniqueCount >= 1200);
}

// 13. Same creator + same cycle + same seed → deterministic (stable, never regenerates).
console.log('\n[Determinism / no regeneration]');
{
  const bounds = getCycleBounds(new Date('2026-11-15T00:00:00Z'));
  const seed = hashString('stable-user|2026-11|0');
  const p1 = generateSchedulePattern(bounds, seed);
  const p2 = generateSchedulePattern(bounds, seed);
  check('same seed produces identical schedule (stable across refresh)', p1.fingerprint === p2.fingerprint);
  check('same seed produces identical daily targets', JSON.stringify(p1.days) === JSON.stringify(p2.days));
}

// 14. Randomization produces varied calendars (not all identical).
console.log('\n[Randomization variety]');
{
  const bounds = getCycleBounds(new Date('2026-11-15T00:00:00Z'));
  const set = new Set();
  for (let i = 0; i < 50; i++) {
    const p = generateSchedulePattern(bounds, hashString(`v${i}|${bounds.cycle_month}|${i}`));
    set.add(p.fingerprint);
  }
  check('randomization produces varied calendars (50 seeds → multiple distinct)', set.size > 10);
}

// 15. Partial-week boundary days are handled (no crash, valid targets).
console.log('\n[Partial-week handling]');
{
  // 2026-11 starts on a Sunday → first week is partial (1 day), last week partial.
  const bounds = { cycle_month: '2026-11', cycle_start: '2026-11-01', cycle_end: '2026-11-30' };
  const p = generateSchedulePattern(bounds, hashString('partial|2026-11|0'));
  const partialDays = p.days.filter((d) => !d.is_complete_week_day);
  check('partial-week boundary days exist and are active (no off-day)', partialDays.length > 0 &&
    partialDays.every((d) => !d.is_off_day && d.subscriber_target >= 1));
  check('partial-week days do not violate total', p.days.reduce((s, d) => s + d.subscriber_target, 0) === 90);
}

console.log(`\n=== Results: ${pass} passed, ${fail} failed ===\n`);
process.exit(fail > 0 ? 1 : 0);
