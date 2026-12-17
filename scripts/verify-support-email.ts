import { wrapGenVEmailHtml } from '../server/services/email.js';

const html = wrapGenVEmailHtml({
  badgeText: 'Test',
  badgeColor: '#059669',
  heading: 'Test Email',
  bodyHtml: '<p>Body</p>',
  ctaLabel: 'Click',
  ctaUrl: 'https://example.com',
});

const hasSupport = html.includes('Need assistance? Contact us at');
const hasMailto = html.includes('mailto:hello@joingenv.com');
const hasEmail = html.includes('hello@joingenv.com');

console.log('Contains support line:', hasSupport);
console.log('Contains mailto link:', hasMailto);
console.log('Contains email text:', hasEmail);

const idx = html.indexOf('GEN V (Generation Value)');
console.log('--- Footer section ---');
console.log(html.slice(idx - 20, idx + 450));

if (hasSupport && hasMailto && hasEmail) {
  console.log('\n✅ Email wrapper support line verified.');
} else {
  console.log('\n❌ Email wrapper support line missing.');
  process.exit(1);
}
