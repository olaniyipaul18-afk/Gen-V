# GEN V — Founder Cloud Deployment & Sharing Guide

Everything in **GEN V** has been hardened for one-pass cloud deployment so you can get a permanent, shareable HTTPS link (e.g. `https://gen-v.onrender.com`, `https://gen-v.up.railway.app`, or your own custom domain like `https://genv.africa`) in **3–5 minutes**.

---

## What Happens Automatically on First Boot

You do **not** need to run any manual SQL migrations or seed scripts after deploying:
1. On startup, the server detects `DATABASE_URL` (managed cloud PostgreSQL) — or falls back automatically to embedded PostgreSQL 19 if `DATABASE_URL` is not yet attached.
2. It executes `server/db/schema.sql` (all **47 normalized tables** & indexes) and `server/db/rls.sql` (**Row Level Security** policies).
3. If the database is empty, `server/db/seed.ts` automatically populates all **46 niches**, **30 Pods**, **24 realistic demo creators**, **Academy programmes**, **Conferences & Workshops**, **Community discussions**, and the **5 instant role-preview accounts**.

---

## Step 1: Grab Your Deployment Package

Download **`gen-v-deploy.zip`** from your Arena workspace files and unzip it on your computer.

To push it to a private GitHub repository (used by Render or Railway):

```bash
cd gen-v
git init
git add .
git commit -m "Initial GEN V platform release"
git branch -M main
git remote add origin https://github.com/<your-username>/gen-v.git
git push -u origin main
```

*(No Git CLI installed? Create a new empty private repository on GitHub.com, click **"uploading an existing file"**, and drag the unzipped files inside `gen-v` into the browser).*

---

## Step 2: Choose Your Hosting Platform

### Option A — Railway.app (Fastest & Zero Cold Starts — ~2 Minutes)
Best when sharing with co-founders & investors because the app stays warm and responds instantaneously.

1. Go to **[railway.app](https://railway.app)** and click **New Project → Deploy from GitHub repo** → choose your `gen-v` repository.
   *(Alternative without GitHub: run `npx @railway/cli login && npx @railway/cli init && npx @railway/cli up` right inside your unzipped `gen-v` folder!)*
2. Inside the Railway project canvas, click **+ New → Database → Add PostgreSQL**.
3. Click your **`gen-v`** service → **Variables** → add:
   - `DATABASE_URL` → `${{Postgres.DATABASE_URL}}`
   - `JWT_SECRET` → any strong random secret phrase
   - `ENCRYPTION_KEY_HEX` → any 64-character hex string (or random secret phrase)
4. Go to **Settings → Networking → Generate Domain**.
5. Your permanent HTTPS URL is live immediately!

---

### Option B — Render.com Blueprint (Free Tier Included — ~4 Minutes)
We included a pre-wired **`render.yaml`** Blueprint that provisions **both** the web server and PostgreSQL automatically.

1. Go to **[dashboard.render.com](https://dashboard.render.com)** → click **New +** → **Blueprint**.
2. Connect your `gen-v` GitHub repository and click **Apply**.
3. Render automatically reads `render.yaml`, creates:
   - **`gen-v-postgres`** (Managed PostgreSQL database)
   - **`gen-v`** (Node 20 Web Service with `JWT_SECRET` and `ENCRYPTION_KEY_HEX` auto-generated)
4. Once the build finishes (~90 seconds), Render gives you your live URL: `https://gen-v.onrender.com`.

> **Pro Tip for Free Permanent Postgres:** Render's free Postgres tier resets after 30 days unless upgraded ($7/mo). If you want a **free-forever** PostgreSQL database right away, create a free project on **[Neon.tech](https://neon.tech)** or **[Supabase.com](https://supabase.com)** and paste its `postgresql://...` URI into `DATABASE_URL` on Render!

---

## Step 3: Optional Live API Keys (Add Anytime Later)

Per `MVP.pdf` §22, **GEN V never breaks when external API keys are absent** — manual channel lookup, Pod Leader proof review, and sandbox ₦500 membership work out of the box. Whenever you are ready to go live with cohort traffic, add these environment variables in your host dashboard:

| Variable | Purpose |
| :--- | :--- |
| `YOUTUBE_API_KEY` | Live YouTube Data API v3 channel & video statistics sync (can also be pasted in **Admin → Settings & API**) |
| `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` | Live "Connect YouTube" OAuth 2.0 channel verification |
| `PAYSTACK_SECRET_KEY` | Live ₦500/month Naira checkout redirect via Paystack |
| `PUBLIC_APP_URL` | Your final custom domain (e.g. `https://app.genv.africa`) |

---

## Step 4: Copy-Paste Message for Co-Founders & Stakeholders

Once your URL is live, you can share this walkthrough note directly on WhatsApp or email:

> **GEN V — Interactive Platform Preview**
>
> Live Link: `<PASTE_YOUR_LIVE_URL>`
>
> Everything is connected to a live PostgreSQL database. You can test all 4 platform roles in 1 click using the **Instant Workspace Preview** cards on the home page (or the role switcher dropdown in the top bar):
>
> 1. **Demo Creator (Tunde — 247/1,000 Subs):** Test completing today's remaining 2 daily YouTube assignments, check the 0→1,000 milestone bar (3 subs away from *Riser*!), and explore the **Academy, Conferences & Collaborations Hub**.
> 2. **Demo Pod Leader (Chidinma — Pod 01):** Open **Pod Leader Studio** to approve pending member subscription proofs (+1 Reciprocity Credit), view decrypted WhatsApp outreach contacts for Pod 01, and log a bi-monthly channel policy audit.
> 3. **Demo Moderator (Ibrahim):** Open **Admin & Moderation → Reports & Appeals** to review confidential 72h SLA reports and paused member appeals.
> 4. **Demo Admin (Korede):** Open **Admin & Moderation** to inspect all **30 Pods (1,200 capacity)**, run the **Automation Engine** jobs on demand, add custom Niches/Sub-Niches, send Broadcasts, and adjust engine thresholds.
> 5. **Full Onboarding Test:** Click **Join the Movement** on the landing page to register a fresh creator account and walk through all 5 steps of Creator Onboarding.
