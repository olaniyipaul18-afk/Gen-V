import 'dotenv/config';
import { query } from '../server/db/client.js';

const rows = await query(`SELECT n.id, n.user_id, u.email, n.notif_type, n.title, n.body, n.action_tab, n.is_read, n.created_at FROM notifications n JOIN users u ON u.id = n.user_id WHERE n.notif_type = 'LEADER_ALERT' ORDER BY n.created_at DESC LIMIT 10`);
console.log('LEADER_ALERT notifications found:', rows.rows.length);
for (const r of rows.rows) {
  console.log(`- ${r.email} | ${r.title} | tab=${r.action_tab} | read=${r.is_read} | ${r.created_at}`);
}
