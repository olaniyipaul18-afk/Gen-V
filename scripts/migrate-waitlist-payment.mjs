import pg from 'pg';
import { readFileSync } from 'fs';

const env = {};
for (const line of readFileSync('.env', 'utf8').split('\n')) {
  const m = line.match(/^\s*([^#=]+?)\s*=\s*(.*)\s*$/);
  if (m && m[1].startsWith('DATABASE_URL')) env[m[1].trim()] = m[2].trim();
}
const client = new pg.Client({ connectionString: env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await client.connect();

// 1. Add payment_intent + linked_user_id to waitlist_submissions
await client.query(`
  ALTER TABLE waitlist_submissions
  ADD COLUMN IF NOT EXISTS payment_intent TEXT NOT NULL DEFAULT 'SKIP'
  CHECK (payment_intent IN ('SKIP', 'PAY_NOW'));
`);
await client.query(`
  ALTER TABLE waitlist_submissions
  ADD COLUMN IF NOT EXISTS linked_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
`);

// 2. Seed the launch-hold flag: activities frozen until founders unfreeze for January launch.
await client.query(`
  INSERT INTO system_settings (key, value_json, description)
  VALUES ('activities_frozen', $1::jsonb, 'Founder-controlled launch hold. When TRUE, no daily assignments are generated and no member activity can be submitted until activities launch.')
  ON CONFLICT (key) DO NOTHING
`, [JSON.stringify({ value: true })]);

// 3. Seed early-access payment cap (first 50) for the waitlist "Be among the first 50" header.
await client.query(`
  INSERT INTO system_settings (key, value_json, description)
  VALUES ('early_access_payment_limit', $1::jsonb, 'Maximum number of early-access creators allowed to pay before the waitlist payment window closes.')
  ON CONFLICT (key) DO NOTHING
`, [JSON.stringify({ value: 50 })]);

const cols = await client.query(`SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'waitlist_submissions' ORDER BY ordinal_position`);
console.log('waitlist_submissions columns:', cols.rows.map(r => r.column_name).join(', '));

const frozen = await client.query(`SELECT key, value_json FROM system_settings WHERE key IN ('activities_frozen','early_access_payment_limit')`);
console.log('seeded flags:', frozen.rows.map(r => `${r.key}=${JSON.stringify(r.value_json)}`).join(', '));

await client.end();
console.log('Migration complete.');
