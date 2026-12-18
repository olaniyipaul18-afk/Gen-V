import 'dotenv/config';
import { signAuthToken } from '../server/lib/crypto.js';

const token = signAuthToken({
  userId: '7832c260-e6c6-475c-8adb-80830eaa5d40',
  email: 'olaniyipaul18@gmail.com',
  roles: ['founder'],
  portalScope: 'REGULAR',
});

const res = await fetch('https://gen-v-nine.vercel.app/api/auth/google/init', {
  method: 'POST',
  headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ intent: 'verify_youtube' }),
});
console.log('OAuth init status:', res.status);
const data = await res.json();
console.log('Response keys:', Object.keys(data));
console.log('configured:', data.configured);
console.log('mode:', data.mode);
console.log('authUrl present:', Boolean(data.authUrl));
if (data.authUrl) console.log('authUrl (truncated):', String(data.authUrl).slice(0, 150));
if (data.error) console.log('ERROR:', data.error);
