# Gen V — `hello@joingenv.com` Support-Contact Integration

**Status: COMPLETE — committed, pushed, deployed, and verified live in production**
**Deployment:** `dpl_FozhFEgGqEbikux42uWBrfqJ6d37` — READY / PROMOTED
**Live URL:** https://gen-v-nine.vercel.app (aliases: `joingenv.com`, `www.joingenv.com`)
**Commit:** `52732e3` — "feat: integrate hello@joingenv.com support contact across website and emails"

## Summary

`hello@joingenv.com` is now integrated as the general-enquiries/support contact in
exactly four locations across the website and automated email experience. No contact
page or contact form was created. All email content, sender configuration
(`notifications@joingenv.com` remains the sender for all platform emails), and
delivery logic were left unchanged.

## Files Updated

| File | Change |
|---|---|
| `src/views/LandingPage.tsx` | Footer "Get in Touch:" line with clickable `mailto:hello@joingenv.com` (slate-600 label, rose-400 hover, underline). |
| `src/views/WaitlistView.tsx` | Subtle line below the waitlist form: "Questions about joining Gen V? Reach us at hello@joingenv.com." — clickable. |
| `src/views/OnboardingWizard.tsx` | Discreet line below the Step 1 (registration) submit button and below the Step 2 (payment) submit button: "Need help with registration or payment? Contact hello@joingenv.com." — clickable; does not interfere with payment instructions or primary actions. |
| `server/services/email.ts` | Support line added **once** to the shared `wrapGenVEmailHtml` footer: "Need assistance? Contact us at `hello@joingenv.com`." — clickable `mailto:` link. Applies consistently to **all** automated templates via the shared wrapper; per-template code, sender config, and delivery logic untouched. |

## Verification

**Local / build**
- `npx tsc --noEmit` — clean.
- `npm run build` — green.
- `scripts/verify-support-email.ts` — wrapper HTML contains support line, `mailto:hello@joingenv.com`, and the visible email text.
- Built client bundle contains 4 `mailto:hello@joingenv.com` occurrences and all four support strings; server bundle `api/index.js` contains the support line + mailto.
- `POST /api/waitlist/join` (skip) — returns `nextAction:"joined_waitlist"` and dispatches the confirmation email (email path confirmed working).

**Live production (https://gen-v-nine.vercel.app)**
- `GET /api/health` → `{"ok":true,"service":"GEN V",...}` ✅
- Page title — "GEN V — Creator Community & Growth Operating System" ✅
- Served frontend bundle (`/assets/index-Dkaqb9yR.js`) contains `mailto:hello@joingenv.com` ✅
- `POST /api/waitlist/join` (skip, test address `prod-support-line@test.local`) → `success:true`, `nextAction:"joined_waitlist"` — confirmation email dispatched via Resend; the support line travels in the shared wrapper ✅

## Constraints honoured
- ✅ No Contact Us page or contact form created.
- ✅ `hello@joingenv.com` used strictly for general enquiries/support.
- ✅ `notifications@joingenv.com` remains the sender for all automated platform emails.
- ✅ No changes to authentication, payment verification, permissions, or notification workflows.
- ✅ Existing design system, layout, responsive behaviour preserved; existing components reused.
