import { query } from './client.js';
import { decryptAtRest, hashPhoneForLookup } from '../lib/crypto.js';
import {
  DEFAULT_BANK_TRANSFER_CONFIG,
  DEFAULT_SUBSCRIPTION_PLANS,
  rebalanceAllPodsAndAssignUnassigned,
  recalculateLeaderboards,
} from '../services/engine.js';

const ALL_MVP_NICHES: Array<{ name: string; group: string; subs?: string[] }> = [
  { name: 'Technology', group: 'Tech & Science', subs: ['AI & Automation', 'Smartphones', 'Software & Coding', 'Gadgets'] },
  { name: 'Finance', group: 'Money & Business', subs: ['Investing', 'Personal Finance', 'Savings & Wealth', 'Fintech'] },
  { name: 'Education', group: 'Knowledge', subs: ['Study Hacks', 'Academic Tutorials', 'Skill Mastery', 'STEM'] },
  { name: 'Business', group: 'Money & Business', subs: ['SME Growth', 'Case Studies', 'Operations', 'Marketing'] },
  { name: 'Entertainment', group: 'Culture & Media', subs: ['Pop Culture', 'Reactions', 'Showbiz', 'Trends'] },
  { name: 'Gaming', group: 'Tech & Science', subs: ['EA FC / Sports', 'Mobile Gaming', 'Esports', 'Walkthroughs'] },
  { name: 'Faith', group: 'Lifestyle & Society', subs: ['Devotionals', 'Faith & Purpose', 'Gospel Reflections'] },
  { name: 'Personal development', group: 'Lifestyle & Society', subs: ['Productivity', 'Habits', 'Mindset'] },
  { name: 'Fashion', group: 'Style & Living', subs: ['Streetwear', 'African Contemporary', 'Styling Tips'] },
  { name: 'Beauty', group: 'Style & Living', subs: ['Skincare', 'Makeup Tutorials', 'Natural Hair'] },
  { name: 'Food', group: 'Style & Living', subs: ['Nigerian Recipes', 'Street Food', 'Budget Meals', 'Baking'] },
  { name: 'Travel', group: 'Style & Living', subs: ['West Africa', 'City Guides', 'Budget Travel'] },
  { name: 'Sports', group: 'Culture & Media', subs: ['Football Analysis', 'AFCON & Super Eagles', 'Athletics'] },
  { name: 'News/commentary', group: 'Culture & Media', subs: ['Current Affairs', 'Social Commentary', 'Explainers'] },
  { name: 'Documentaries', group: 'Knowledge', subs: ['Mini-Docs', 'African Profiles', 'Investigative'] },
  { name: 'Comedy & skits', group: 'Culture & Media', subs: ['Relatable Skits', 'Stand-up', 'Satire'] },
  { name: 'Music', group: 'Culture & Media', subs: ['Afrobeats Production', 'Covers & Vocals', 'Music Breakdown'] },
  { name: 'Health & wellness', group: 'Health', subs: ['Nutrition', 'Preventive Health', 'Holistic Living'] },
  { name: 'Fitness', group: 'Health', subs: ['Home Workouts', 'Strength Training', 'Calisthenics'] },
  { name: 'Parenting & family', group: 'Lifestyle & Society', subs: ['Modern Parenting', 'Family Vlogs'] },
  { name: 'Relationships & dating', group: 'Lifestyle & Society', subs: ['Intentional Dating', 'Marriage & Communication'] },
  { name: 'Automotive', group: 'Tech & Science', subs: ['Car Reviews', 'Maintenance Tips', 'Auto Market'] },
  { name: 'Agriculture', group: 'Money & Business', subs: ['Agribusiness', 'Poultry & Crop Farming', 'Food Systems'] },
  { name: 'Real estate', group: 'Money & Business', subs: ['Property Tours', 'Land Banking', 'Architecture'] },
  { name: 'Art & design', group: 'Creative Arts', subs: ['UI/UX & Graphic Design', 'Illustration', '3D & Motion'] },
  { name: 'Photography & videography', group: 'Creative Arts', subs: ['Mobile Filmmaking', 'Lighting & Color', 'Editing'] },
  { name: 'Politics', group: 'Knowledge', subs: ['Civic Education', 'Policy Analysis'] },
  { name: 'Science', group: 'Tech & Science', subs: ['Everyday Science', 'Space & Future'] },
  { name: 'History & culture', group: 'Knowledge', subs: ['African History', 'Heritage & Traditions'] },
  { name: 'Languages', group: 'Knowledge', subs: ['Yoruba / Igbo / Hausa', 'French & Global Languages'] },
  { name: 'Career & jobs', group: 'Money & Business', subs: ['Remote Tech Jobs', 'CV & Interviews', 'Global Talent'] },
  { name: 'Entrepreneurship', group: 'Money & Business', subs: ['Founder Stories', 'Bootstrapping', 'Creator Economy'] },
  { name: 'Home & DIY', group: 'Style & Living', subs: ['Interior Setup', 'Solar & Power DIY', 'Organization'] },
  { name: 'Pets & animals', group: 'Style & Living', subs: ['Dog Training', 'Animal Care'] },
  { name: 'Motivation', group: 'Lifestyle & Society', subs: ['Resilience', 'Builder Stories'] },
  { name: 'Reviews & unboxing', group: 'Tech & Science', subs: ['Creator Gear', 'Budget Tech', 'Honest Reviews'] },
  { name: 'Storytelling & podcasts', group: 'Creative Arts', subs: ['Video Podcasts', 'Narrative Essays', 'Interviews'] },
  { name: 'Social causes & advocacy', group: 'Lifestyle & Society', subs: ['Youth Empowerment', 'Community Impact'] },
  { name: 'Lifestyle vlogs', group: 'Style & Living', subs: ['Day in the Life', 'City Living', 'Student Life'] },
  { name: 'Crypto & web3', group: 'Money & Business', subs: ['Blockchain Education', 'DeFi Safety', 'Digital Assets'] },
  { name: 'Mental health', group: 'Health', subs: ['Creator Burnout', 'Emotional Wellness', 'Therapy Talks'] },
  { name: 'Event planning & weddings', group: 'Style & Living', subs: ['Owambe & Event Design', 'Vendor Guides'] },
  { name: 'Nollywood & film', group: 'Creative Arts', subs: ['Short Films', 'Film Criticism', 'Behind the Scenes'] },
  { name: 'Spoken word & poetry', group: 'Creative Arts', subs: ['Performance Poetry', 'Visual Spoken Word'] },
  { name: 'Diaspora life', group: 'Lifestyle & Society', subs: ['Relocation Realities', 'Cross-Cultural Stories'] },
  { name: 'Hustle & side income', group: 'Money & Business', subs: ['Freelancing', 'Digital Products', 'Creator Monetization'] },
];

function slugify(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Production Reference Bootstrap:
 * Seeds ONLY structural platform reference data (System Roles, Tracks, 46 Niches + Sub-Niches,
 * 30 Pods at 40-member capacity, Community Rules, Academy/Event Catalogs, and System Settings).
 * Never seeds demo user accounts, mock channels, or hardcoded Founder passwords.
 */
export async function seedDatabaseIfEmpty(): Promise<void> {
  // 1. Ensure Core System Roles ("Founder", "Admin", "Pod Leader", "Member")
  const coreRoles = [
    {
      slug: 'creator',
      name: 'Member',
      tier: 'creator',
      desc: 'Active GEN V YouTube creator member participating in daily growth and Pod accountability.',
    },
    {
      slug: 'pod_leader',
      name: 'Pod Leader',
      tier: 'pod_leader',
      desc: 'Coordinates a 40-member Pod, manages 20 direct-Pod referral slots, reviews tagged reports, and conducts quarterly audits.',
    },
    {
      slug: 'admin_moderator',
      name: 'Admin',
      tier: 'community_admin',
      desc: 'Admin role (migrated from legacy Moderator) supervising Pods, reports, and broadcast drafts.',
    },
    {
      slug: 'community_admin',
      name: 'Admin',
      tier: 'community_admin',
      desc: 'Supervises assigned Pods, manages reports, tags Pod Leaders, and drafts broadcasts for Founder approval.',
    },
    {
      slug: 'founder',
      name: 'Founder',
      tier: 'founder',
      desc: 'Highest executive authority across GEN V with full control over payment verification, Admins, Pods, and platform settings.',
    },
  ];

  for (const r of coreRoles) {
    await query(
      `INSERT INTO roles (slug, name, description, permission_tier, is_system_role)
       VALUES ($1, $2, $3, $4, TRUE)
       ON CONFLICT (slug) DO UPDATE SET
         name = EXCLUDED.name,
         description = EXCLUDED.description,
         permission_tier = EXCLUDED.permission_tier,
         is_system_role = TRUE`,
      [r.slug, r.name, r.desc, r.tier]
    );
  }

  // 2. Tracks
  const tracksData = [
    { slug: 'long-form-builder', name: 'Long-Form Builder', description: '8–20 min narrative, educational, or documentary videos engineered for deep watch hours.', min: 4 },
    { slug: 'hybrid-accelerator', name: 'Hybrid Accelerator', description: 'Weekly flagship long-form upload paired with 2–3 high-discovery YouTube Shorts.', min: 6 },
    { slug: 'shorts-craft', name: 'Shorts Velocity', description: 'High-retention 45–60s vertical storytelling with rapid publishing cadence.', min: 8 },
    { slug: 'podcast-essay', name: 'Podcast & Video Essay', description: 'Conversational episodes, interviews, and deep-dive commentary.', min: 4 },
  ];
  for (const t of tracksData) {
    await query(
      `INSERT INTO tracks (slug, name, description, min_uploads_per_month)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (slug) DO NOTHING`,
      [t.slug, t.name, t.description, t.min]
    );
  }

  // 3. All 46 Niches + Sub-Niches
  for (const n of ALL_MVP_NICHES) {
    const nRes = await query<{ id: number }>(
      `INSERT INTO niches (name, slug, category_group)
       VALUES ($1, $2, $3)
       ON CONFLICT (slug) DO UPDATE SET category_group = EXCLUDED.category_group
       RETURNING id`,
      [n.name, slugify(n.name), n.group]
    );
    const nid = nRes.rows[0]?.id;
    if (nid && n.subs) {
      for (const s of n.subs) {
        await query(
          `INSERT INTO sub_niches (niche_id, name, slug) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
          [nid, s, slugify(s)]
        );
      }
    }
  }

  // 4. 30 Pods Architecture (40 members per Pod across 30 Pods = 1,200 Cohort Capacity)
  const existingPods = await query<{ cnt: number }>('SELECT COUNT(*)::int AS cnt FROM pods');
  if ((existingPods.rows[0]?.cnt ?? 0) === 0) {
    const namedPods = [
      {
        num: 1,
        name: 'Pod 01 — Lagos Vanguard',
        desc: 'Cohort 1 pod uniting Tech, Finance, Nollywood, Skits & Beauty creators.',
        niches: ['Technology', 'Finance', 'Nollywood & film', 'Comedy & skits', 'Beauty'],
      },
      {
        num: 2,
        name: 'Pod 02 — Ibadan Signal',
        desc: 'Builders focused on Storytelling, Agriculture, Home DIY, Music Production & STEM.',
        niches: ['Storytelling & podcasts', 'Agriculture', 'Home & DIY', 'Music', 'Education'],
      },
      {
        num: 3,
        name: 'Pod 03 — Abuja Storycraft',
        desc: 'Narrative-first pod across Documentaries, Filmmaking, Spoken Word, Career & Web3.',
        niches: ['Documentaries', 'Photography & videography', 'Spoken word & poetry', 'Career & jobs', 'Crypto & web3'],
      },
      {
        num: 4,
        name: 'Pod 04 — Pan-African Builders',
        desc: 'Cross-border creators spanning Entrepreneurship, Tech Reviews, Diaspora, Sports & Hustle.',
        niches: ['Entrepreneurship', 'Reviews & unboxing', 'Diaspora life', 'Sports', 'Hustle & side income'],
      },
    ];

    for (const pd of namedPods) {
      await query(
        `INSERT INTO pods (pod_number, name, description, capacity, whatsapp_link, focus_niches, is_active)
         VALUES ($1, $2, $3, 40, '', $4::jsonb, TRUE)
         ON CONFLICT (pod_number) DO NOTHING`,
        [pd.num, pd.name, pd.desc, JSON.stringify(pd.niches)]
      );
    }

    for (let pNum = 5; pNum <= 30; pNum++) {
      const label = `Pod ${String(pNum).padStart(2, '0')} — Cohort Wave ${pNum <= 15 ? 'A' : 'B'}`;
      await query(
        `INSERT INTO pods (pod_number, name, description, capacity, whatsapp_link, focus_niches, is_active)
         VALUES ($1, $2, 'Cohort 1 creator pod (40-member capacity).', 40, '', $3::jsonb, $4)
         ON CONFLICT (pod_number) DO NOTHING`,
        [
          pNum,
          label,
          JSON.stringify(['Technology', 'Education', 'Entertainment', 'Business', 'Lifestyle vlogs']),
          pNum <= 6,
        ]
      );
    }
  }

  // 5. Community Rules (v1.0)
  const rules = [
    {
      code: 'RULE-01',
      title: 'Genuine Peer Discovery & Authentic Engagement (YouTube Policy Alignment)',
      body: 'GEN V is a creator-development and genuine peer discovery ecosystem — never a bot farm or blind sub-for-sub trap. Before subscribing to an assigned peer, watch at least 2–3 minutes of their work, engage authentically with their craft, and never unsubscribe after verification.',
    },
    {
      code: 'RULE-02',
      title: 'Daily 11:59 PM Accountability Commitment',
      body: 'Active creators receive 3 curated peer channels daily and must complete discovery and verification before 11:59 PM in their local timezone. Missed tasks trigger WARNING at 24h, PAUSED at 48h (stopping inbound growth), and SUSPENDED review at Day 4.',
    },
    {
      code: 'RULE-03',
      title: 'Minimum 4 Quality Uploads Per Month',
      body: 'Subscriber numbers mean nothing without content worth watching. Every GEN V creator commits to publishing at least 4 original videos per month and participating in Pod accountability check-ins.',
    },
    {
      code: 'RULE-04',
      title: 'Content Standards & Quarterly Pod Channel Policy Audit',
      body: 'Channels must never publish explicit content, hate speech, violence incitement, or intellectual property theft. Pod Leaders conduct a Quarterly Pod Channel Policy Audit every 90 days.',
    },
    {
      code: 'RULE-05',
      title: 'Leave of Absence & Fair Reciprocity',
      body: 'Facing exams, travel, or illness? Request an official Leave of Absence (up to 3 days, max once in 6 months and twice a year) before missing tasks so peers in your growth loop are never left waiting.',
    },
    {
      code: 'RULE-06',
      title: 'Privacy & Nigeria Data Protection Act (NDPA) Protection',
      body: 'Phone numbers are encrypted at rest and visible strictly to your Pod Leader and Platform Admins for accountability support. You may export or request deletion of your personal data at any time.',
    },
  ];
  for (const r of rules) {
    await query(
      `INSERT INTO community_rules (version, section_code, title, body)
       VALUES ('v1.0', $1, $2, $3)
       ON CONFLICT (section_code) DO NOTHING`,
      [r.code, r.title, r.body]
    );
  }

  // 6. Academy Curriculum & Community Events Reference Catalog (zero fake user records)
  const progCount = await query<{ cnt: number }>('SELECT COUNT(*)::int AS cnt FROM training_programs');
  if ((progCount.rows[0]?.cnt ?? 0) === 0) {
    const programs = [
      {
        title: 'The First 30 Seconds: High-Retention Hook & Storytelling Architecture',
        category: 'Storytelling & Retention',
        level: 'Core Curriculum',
        mins: 65,
        instructor: 'GEN V Academy',
        role: 'Narrative & Retention Faculty',
        summary: 'Align your title promise, visual cold-open, and 3-act story tension for sustained viewer retention.',
        modules: [
          'Packaging Before Filming: Writing 3 Title + Thumbnail Hypotheses',
          'The 15-Second Visual Proof Hook',
          'Mid-Video Pattern Interrupts & Open Loops',
          'End-Screen Bridge: Session Watch-Time Design',
        ],
      },
      {
        title: 'Naira-Smart Production: Crisp Audio & Studio Lighting on a Tight Budget',
        category: 'Production & Gear',
        level: 'Practical Studio',
        mins: 50,
        instructor: 'GEN V Production Lab',
        role: 'Cinematography & Audio',
        summary: 'Build a rechargeable LED + clean wireless mic workflow engineered for consistent creator production.',
        modules: [
          'Window + Rechargeable Cob Light Key/Rim Setup',
          'Treating Room Echo with Everyday Materials',
          'Smartphone 24fps Manual Exposure & White Balance Lock',
          'Battery-First Shooting Workflow',
        ],
      },
      {
        title: 'CTR Thumbnail Lab: Psychology of Clicks Without Clickbait',
        category: 'Packaging & Design',
        level: 'All Creators',
        mins: 45,
        instructor: 'GEN V Packaging Lab',
        role: 'Packaging & Visual Strategy',
        summary: 'Master the 3-element rule, mobile squint test, and curiosity-gap contrast.',
        modules: [
          'Designing for YouTube Mobile Home',
          '3 Focal Points Max: Subject, Context, Curiosity Gap',
          'Running A/B Thumbnail Tests Inside YouTube Studio',
        ],
      },
    ];
    for (const pr of programs) {
      await query(
        `INSERT INTO training_programs (title, category, level, duration_minutes, instructor_name, instructor_role, summary, modules_json, enrolled_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 0)`,
        [pr.title, pr.category, pr.level, pr.mins, pr.instructor, pr.role, pr.summary, JSON.stringify(pr.modules)]
      );
    }
  }
}

/**
 * Idempotent non-destructive production upgrade routine executed on startup:
 * - Removes any legacy demo accounts (is_demo = TRUE) and legacy placeholder demo founder accounts
 * - Renames any Moderator role references to Admin
 * - Ensures configurable Bank Transfer settings, 4 Subscription Plans, 40-member Pod cap, and system settings
 * - Never overwrites real users, real Founders, or real payment records.
 */
export async function ensureUpgradesAndFounderAccounts(): Promise<void> {
  // 1. Purge any legacy demo user accounts (is_demo = TRUE) and legacy hardcoded demo founder emails
  await query(`DELETE FROM users WHERE is_demo = TRUE`);
  await query(
    `DELETE FROM users
     WHERE email IN ('paul.founder@genv.africa', 'korede.founder@genv.africa')`
  );

  // 2. Migrate any legacy 'admin_moderator' user_roles to 'community_admin' ("Admin")
  const adminRoleRes = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = 'community_admin'`);
  const modRoleRes = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = 'admin_moderator'`);
  if (adminRoleRes.rows[0]?.id && modRoleRes.rows[0]?.id) {
    const adminRoleId = adminRoleRes.rows[0].id;
    const modRoleId = modRoleRes.rows[0].id;
    await query(
      `INSERT INTO user_roles (user_id, role_id)
       SELECT user_id, $1 FROM user_roles WHERE role_id = $2
       ON CONFLICT DO NOTHING`,
      [adminRoleId, modRoleId]
    );
    await query(`DELETE FROM user_roles WHERE role_id = $1`, [modRoleId]);
  }

  await query(`UPDATE roles SET name = 'Founder' WHERE slug = 'founder'`);
  await query(`UPDATE roles SET name = 'Admin', permission_tier = 'community_admin' WHERE slug IN ('community_admin', 'admin_moderator')`);
  await query(`UPDATE roles SET name = 'Pod Leader' WHERE slug = 'pod_leader'`);
  await query(`UPDATE roles SET name = 'Member' WHERE slug = 'creator'`);

  // 3. Ensure core production system_settings
  const todayIso = new Date().toISOString().slice(0, 10);
  const nextRotIso = new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString();

  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('bank_transfer_config', $1::jsonb, 'Configurable manual bank transfer destination account details')
     ON CONFLICT (key) DO NOTHING`,
    [JSON.stringify(DEFAULT_BANK_TRANSFER_CONFIG)]
  );

  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('pod_capacity', '{"value":40}'::jsonb, 'Maximum creators per Pod (40 members across 30 Pods)')
     ON CONFLICT (key) DO UPDATE SET
       value_json = '{"value":40}'::jsonb,
       description = 'Maximum creators per Pod (40 members across 30 Pods)'`
  );

  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('monthly_fee_ngn', '{"value":1000}'::jsonb, 'Monthly GEN V membership subscription in Naira (₦1,000)')
     ON CONFLICT (key) DO NOTHING`
  );

  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('subscription_plans_config', $1::jsonb, 'Four GEN V subscription plans (Monthly, Quarterly, Six Months, Annual)')
     ON CONFLICT (key) DO NOTHING`,
    [JSON.stringify({ plans: DEFAULT_SUBSCRIPTION_PLANS })]
  );

  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('multi_account_discount_config', $1::jsonb, 'Founder-configurable multi-account discount tiers')
     ON CONFLICT (key) DO NOTHING`,
    [
      JSON.stringify({
        enabled: false,
        tiers: [
          { accountNumber: 2, discountPct: 0 },
          { accountNumber: 3, discountPct: 0 },
          { accountNumber: 4, discountPct: 0 },
        ],
      }),
    ]
  );

  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('referral_config', $1::jsonb, 'Referral value configuration (1 successful referral = 1 value)')
     ON CONFLICT (key) DO NOTHING`,
    [JSON.stringify({ enabled: true, valuePerReferral: 1, futureCategoriesEnabled: false })]
  );

  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('pod_rotation_config', $1::jsonb, 'Automatic Quarterly Pod Rotation configuration (90 days, 40 members/Pod)')
     ON CONFLICT (key) DO UPDATE SET
       value_json = jsonb_set(system_settings.value_json, '{maxPodCapacity}', '40'::jsonb, true)`,
    [
      JSON.stringify({
        autoRotationEnabled: true,
        intervalDays: 90,
        maxPodCapacity: 40,
        lastRotationAt: null,
        nextRotationDueAt: nextRotIso,
      }),
    ]
  );

  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('automation_controller', $1::jsonb, 'Autonomous Assignment & Accountability Engine supervisor state')
     ON CONFLICT (key) DO NOTHING`,
    [
      JSON.stringify({
        enabled: true,
        pausedByAdmin: false,
        overrideReason: '',
        dailyDistributionEnabled: true,
        accountabilityEnforcementEnabled: true,
        leaderboardSyncEnabled: true,
        quarterlyAuditAlertsEnabled: true,
        quarterlyPodRotationEnabled: true,
        lastAutoCycleDate: todayIso,
        lastHeartbeatAt: new Date().toISOString(),
      }),
    ]
  );

  await query(`UPDATE pods SET capacity = 40`);

  // Backfill phone_hash on real profiles if needed
  const phoneRows = await query<{ user_id: string; phone_encrypted: string | null }>(
    `SELECT user_id, phone_encrypted FROM profiles WHERE phone_encrypted IS NOT NULL AND phone_hash IS NULL`
  );
  for (const pr of phoneRows.rows) {
    const plain = decryptAtRest(pr.phone_encrypted);
    const pHash = hashPhoneForLookup(plain);
    if (pHash) {
      await query(`UPDATE profiles SET phone_hash = $2 WHERE user_id = $1`, [pr.user_id, pHash]);
    }
  }

  await rebalanceAllPodsAndAssignUnassigned();
  await recalculateLeaderboards();
}
