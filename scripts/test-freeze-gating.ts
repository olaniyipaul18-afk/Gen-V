import 'dotenv/config';
import {
  runDailyAssignmentCycleForAll,
  generateDailyAssignmentsForMember,
  isActivitiesFrozen,
  getSystemConfig,
} from '../server/services/engine.js';
import { query } from '../server/db/client.js';

const cfg = await getSystemConfig();
console.log('activitiesFrozen (config):', cfg.activitiesFrozen, '| earlyAccessPaymentLimit:', cfg.earlyAccessPaymentLimit);
console.log('isActivitiesFrozen():', await isActivitiesFrozen());

// FROZEN: the daily cycle must skip entirely.
const frozenCycle = await runDailyAssignmentCycleForAll();
console.log('runDailyAssignmentCycleForAll (frozen):', JSON.stringify(frozenCycle));

// Find any onboarded, active member to test generateDailyAssignmentsForMember.
const member = await query<{ user_id: string }>(
  `SELECT cp.user_id FROM creator_profiles cp JOIN profiles p ON p.user_id = cp.user_id
   WHERE p.onboarding_completed = TRUE AND cp.membership_status IN ('ACTIVE','WAIVED') LIMIT 1`
);
if (member.rows.length > 0) {
  const uid = member.rows[0].user_id;
  const genFrozen = await generateDailyAssignmentsForMember(uid);
  console.log(`generateDailyAssignmentsForMember(${uid}) (frozen):`, genFrozen);
} else {
  console.log('No onboarded active member found to test generateDailyAssignmentsForMember (frozen).');
}

// Now UNFREEZE and confirm the cycle no longer early-returns with activities_frozen.
await query(`UPDATE system_settings SET value_json = $1::jsonb WHERE key = 'activities_frozen'`, [JSON.stringify({ value: false })]);
console.log('\nAfter unfreezing:');
console.log('isActivitiesFrozen():', await isActivitiesFrozen());
const unfrozenCycle = await runDailyAssignmentCycleForAll();
console.log('runDailyAssignmentCycleForAll (unfrozen):', JSON.stringify(unfrozenCycle));

// Restore frozen = true (launch hold default).
await query(`UPDATE system_settings SET value_json = $1::jsonb WHERE key = 'activities_frozen'`, [JSON.stringify({ value: true })]);
console.log('\nRestored activities_frozen = true.');

console.log('\nFreeze gating test complete.');
