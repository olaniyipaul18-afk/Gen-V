# Task 4 — Leader Alerts: In-App Notifications Instead of Email

## Summary

Stopped the automated multi-recipient leader notification emails (which were burning
the Resend 100 emails/day limit — each event fanned out to all founders/admins) and
delivered leader alerts as **in-app notifications on the Founders Portal** instead.

Commit: `1ff0806` — Deployment: `dpl_AoL5NCdxuWM8nr81tUaKp9zKGGaW` (READY/PROMOTED)
Live at: `gen-v-nine.vercel.app` / `joingenv.com` / `www.joingenv.com`

## What changed

### Server

1. **`server/services/leaderNotifications.ts`** — `notifyLeaders()` rewritten:
   - Still reads the `leader_notification_config` (event-type opt-in filter) and
     resolves recipients via `resolveLeaderRecipients()` (explicit `recipientUserIds`
     or default founders + community_admin + admin_moderator).
   - For each recipient, **inserts an in-app `notifications` row**:
     `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
      VALUES ($1, 'LEADER_ALERT', $2, $3, $4)`
     where `action_tab = 'payments'` for `payment*` events, else `'dashboard'`.
   - Returns `{ to, status: 'IN_APP_NOTIFICATION' }` per recipient — **no email sent**.
   - Removed the `sendLeaderNotificationEmail` / `resolveProductionOrigin` imports.

2. **`server/db/schema.sql`** + **`server/db/client.ts`** — added `'LEADER_ALERT'` to
   the `notifications.notif_type` CHECK constraint (in both the schema and the
   idempotent ALTER migration) so existing deployments migrate cleanly.

3. **`server/routes/founders.ts`** — three new routes behind `requireFounderPortal`:
   - `GET /api/founders/notifications` — list latest 50 notifications for the founder
     (`notifications` + `unreadCount`).
   - `POST /api/founders/notifications/read-all` — mark all read.
   - `POST /api/founders/notifications/:id/read` — mark one read.
   - Save-config message updated to "Leadership in-app notification settings saved."

### Frontend — `src/views/FoundersPortalView.tsx`

- **Bell button** in the portal header with an unread badge (`9+` when >9).
- **Leader Alerts drawer** — slide-over panel listing recent notifications; unread
  items are highlighted amber, read items muted. "Mark all read" button. Clicking a
  notification with `action_tab = 'payments'` jumps to the **Payments** tab; others
  go to **Overview**.
- Notification list + unread count load on portal entry and refresh on bell click /
  manual refresh.
- **"Leader Notification Recipients" form copy** updated to state alerts are delivered
  **in-app on the Founders Portal**, not by email.

## Scope preserved (unchanged)

- Recipient-facing automated emails are **untouched**: waitlist confirmations,
  payment-awaiting-verification, payment-approved/rejected emails to creators,
  and the manual founder test-email button.
- Sender config (`notifications@joingenv.com`) and email delivery logic unchanged.
- `sendLeaderNotificationEmail` template remains in `emailTemplates.ts` but has no
  callers — left intact per the constraint not to alter existing email content.
- Authentication, payment verification, and permissions logic untouched.

## Verified

- `tsc --noEmit` clean; `npm run build` succeeds.
- Local end-to-end: waitlist join → 2 `LEADER_ALERT` rows created for both founders
  (bezaleelspirit@gmail.com, olaniyipaul18@gmail.com), no emails sent.
- Founders API: `GET /api/founders/notifications` → 200 with `LEADER_ALERT` items and
  `unreadCount`; `POST /read-all` → 200, unread count drops to 0.
- Production: new routes registered (return 401 unauthenticated = auth applied);
  `/api/health` ok; home page renders.

## Acceptance criteria

1. ✅ Leader-notification events no longer send email to founder/admin recipients.
2. ✅ Recipients receive an in-app notification on their portal instead.
3. ✅ Regular recipient emails remain unchanged.
4. ✅ Resend daily quota no longer consumed by leader-alert fan-outs.
