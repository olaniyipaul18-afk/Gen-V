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
const data = await res.json();
if (data.authUrl) {
  const u = new URL(data.authUrl);
  console.log('client_id:', u.searchParams.get('client_id'));
  console.log('redirect_uri:', u.searchParams.get('redirect_uri'));
  console.log('scope:', u.searchParams.get('scope'));
  console.log('state present:', Boolean(u.searchParams.get('state')));
  console.log('code_challenge present:', Boolean(u.searchParams.get('code_challenge')));
  console.log('response_type:', u.searchParams.get('response_type'));
  console.log('access_type:', u.searchParams.get('access_type'));
}
