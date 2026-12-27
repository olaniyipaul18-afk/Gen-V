# Security Remediation — Exposed PostgreSQL URI (GitGuardian)

**Date:** 2026-11-26
**Alert:** GitGuardian detected a PostgreSQL URI exposed in `olaniyipaul18-afk/Gen-V`
**Commit flagged:** `d6a8d88` (Add production E2E verification suite...)
**Status:** ✅ Secret removed from working tree + fully scrubbed from git history + force-pushed.
**⚠️ CRITICAL REMAINING ACTION: Rotate the compromised credentials (see below).**

## What was exposed
A **real Supabase PostgreSQL connection string** was hardcoded as a fallback in two
tracked E2E verification scripts (the scripts already tried `process.env.DATABASE_URL`
first, but had a hardcoded fallback that was never meant to be committed):

- `scripts/e2e-verify.mjs` (line 28 — the exact location GitGuardian flagged)
- `scripts/e2e-email-verify.mjs` (line 38)

A **hardcoded `JWT_SECRET`** fallback was exposed alongside it in both files.

The exposed values have been **redacted from this report** and scrubbed from all history.

## Remediation completed

1. **Removed hardcoded secrets from both scripts.** They now require
   `DATABASE_URL` and `JWT_SECRET` via environment variables and exit with a clear
   error if unset. Verified: script fails gracefully without env vars, loads correctly
   when provided.

2. **Scrubbed secret from all git history** using `git filter-repo --replace-text`,
   replacing both the PostgreSQL URI and the JWT secret across every commit/blob.
   Verified: 0 occurrences remain in any commit across all branches.

3. **Force-pushed rewritten history** to GitHub. Remote `main` now points to the
   clean HEAD `5873899`. Old commits containing the secret are orphaned and will be
   garbage-collected by GitHub.

4. **Scanned all tracked files** for other hardcoded secrets (RESEND_API_KEY,
   ENCRYPTION_SECRET, Supabase keys, etc.) — none found. `.env` is gitignored.

5. **Live site unaffected** — the deployed app reads secrets from Vercel environment
   variables (encrypted), never from the repo. `/` and `/api/health` return 200.

## ⚠️ CRITICAL: Rotate the compromised credentials

Scrubbing git history removes the secret from the repo, but **the credentials themselves
are still valid and were publicly visible on GitHub**. They **must be rotated**.

### Step 1 — Rotate the Supabase PostgreSQL password
In the Supabase dashboard for your project:
- **Project Settings → Database → Password → Regenerate** (this issues a new password)
- Alternatively, via SQL editor: `ALTER USER postgres WITH PASSWORD 'new-strong-password';`

This invalidates the old password in the exposed connection string.

### Step 2 — Rotate the JWT secret
Generate a new random `JWT_SECRET` (e.g. `openssl rand -hex 32`).

### Step 3 — Update Vercel environment variables
After rotating, update the production + preview env vars on Vercel with the NEW values:
- `DATABASE_URL` → new Supabase connection string (with the new password)
- `JWT_SECRET` → new secret

Then **redeploy** so the serverless functions pick up the new values (env-var changes
require a redeploy to take effect).

### Step 4 — Update local `.env`
Replace `DATABASE_URL` and `JWT_SECRET` in the local `.env` with the new values.

### Step 5 — Confirm GitGuardian resolves the alert
After rotation + redeploy, the old credential is invalid. GitGuardian may still show
the historical alert until the repo history is re-scanned; the secret is now removed
from history and the credential is invalidated.

## Summary of commits
- `5873899` fix(security): remove hardcoded secrets from E2E scripts (current HEAD, force-pushed)

## Note
The E2E scripts are development/verification tooling and are not part of the deployed
application runtime. The deployment itself was never exposed to the secret at runtime —
it always used Vercel env vars.
