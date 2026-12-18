import 'dotenv/config';
import { signAuthToken } from '../server/lib/crypto.js';

// Use a founder session token to pass requireAuth
const token = signAuthToken({
  userId: '7832c260-e6c6-475c-8adb-80830eaa5d40',
  email: 'olaniyipaul18@gmail.com',
  roles: ['founder'],
  portalScope: 'REGULAR',
});

const res = await fetch('http://localhost:3000/api/onboarding/youtube/lookup', {
  method: 'POST',
  headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ channelInput: '@mkbhd' }),
});
console.log('Lookup status:', res.status);
const data = await res.json();
console.log('Full response:', JSON.stringify(data, null, 2));
console.log('---');
console.log('Does response have res.channel?', Boolean(data.channel));
console.log('Frontend expects res.channel.title, but server returns:', data.channelName, '/', data.channelHandle);
