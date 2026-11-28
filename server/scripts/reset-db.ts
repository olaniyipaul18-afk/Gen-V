import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeDatabase, initializeDatabase } from '../db/client.js';
import { seedDatabaseIfEmpty } from '../db/seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  const dataDir = path.resolve(__dirname, '../../data/pgdata');
  if (!process.env.DATABASE_URL && fs.existsSync(dataDir)) {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
  await initializeDatabase();
  await seedDatabaseIfEmpty();
  await closeDatabase();
  console.log('Database reset & seeded successfully.');
}

main().catch((err) => {
  console.error('Reset failed:', err);
  process.exit(1);
});
