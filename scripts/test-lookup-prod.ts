import 'dotenv/config';
import { signAuthToken } from '../server/lib/crypto.js';

// Sign a session token for a real founder user (same JWT_SECRET as production)
const token = signAuthToken({
  userId: '7832c260-e6c6-475c-8adb-80830eaa5d40',
  email: 'olaniyipaul18@gmail.com',
  roles: ['founder'],
  portalScope: 'REGULAR',
});

const res = await fetch('https://gen-v-nine.vercel.app/api/onboarding/youtube/lookup', {
  method: 'POST',
  headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ channelInput: '@mkbhd' }),
});
console.log('Production lookup status:', res.status);
const data = await res.json();
console.log('Full response:', JSON.stringify(data, null, 2));
console.log('---');
console.log('Does response have res.channel (what frontend expects)?', Boolean(data.channel));
console.log('Server returns flat fields:', data.channelName, '/', data.channelHandle, '/', data.subscribersCount);
