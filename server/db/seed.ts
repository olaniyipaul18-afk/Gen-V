import bcrypt from 'bcryptjs';
import { query } from './client.js';
import { decryptAtRest, encryptAtRest, hashPhoneForLookup } from '../lib/crypto.js';
import {
  computeEndOfDayForTimezone,
  computeRankFromSubscribers,
  DEFAULT_SUBSCRIPTION_PLANS,
  rebalanceAllPodsAndAssignUnassigned,
  recalculateLeaderboards,
  syncCreatorVideoCount,
  syncMilestonesAndRank,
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

export async function seedDatabaseIfEmpty(): Promise<void> {
  const existingUsers = await query<{ cnt: number }>('SELECT COUNT(*)::int AS cnt FROM users');
  if ((existingUsers.rows[0]?.cnt ?? 0) > 0) {
    return;
  }

  console.log('[GEN V] Seeding initial database, roles, 46 niches, 30-pod architecture, and 24 demo creators...');

  // 1. Roles
  const rolesData = [
    { slug: 'creator', name: 'Creator', tier: 'creator', description: 'Active GEN V YouTube creator participating in daily growth and pod accountability.' },
    { slug: 'pod_leader', name: 'Pod Leader', tier: 'pod_leader', description: 'Coordinates a 40-creator Pod, monitors weekly commitments, and runs quarterly channel policy audits.' },
    { slug: 'admin_moderator', name: 'Admin Moderator', tier: 'admin_moderator', description: 'Reviews reports, appeals, and compliance escalations within the 72-hour response target.' },
    { slug: 'community_admin', name: 'Community Admin', tier: 'community_admin', description: 'Supervises platform operations, pods, niches, automation controls, and system settings.' },
    { slug: 'founder', name: 'Founder', tier: 'founder', description: 'Highest executive authority across GEN V with full control over admins, roles, automation, and platform governance.' },
  ];
  const roleMap: Record<string, number> = {};
  for (const r of rolesData) {
    const res = await query<{ id: number }>(
      `INSERT INTO roles (slug, name, description, permission_tier, is_system_role)
       VALUES ($1, $2, $3, $4, TRUE)
       RETURNING id`,
      [r.slug, r.name, r.description, r.tier]
    );
    roleMap[r.slug] = res.rows[0].id;
  }

  // 2. Tracks
  const tracksData = [
    { slug: 'long-form-builder', name: 'Long-Form Builder', description: '8–20 min narrative, educational, or documentary videos engineered for deep watch hours.', min: 4 },
    { slug: 'hybrid-accelerator', name: 'Hybrid Accelerator', description: 'Weekly flagship long-form upload paired with 2–3 high-discovery YouTube Shorts.', min: 6 },
    { slug: 'shorts-craft', name: 'Shorts Velocity', description: 'High-retention 45–60s vertical storytelling with rapid publishing cadence.', min: 8 },
    { slug: 'podcast-essay', name: 'Podcast & Video Essay', description: 'Conversational episodes, interviews, and deep-dive commentary.', min: 4 },
  ];
  const trackIds: number[] = [];
  for (const t of tracksData) {
    const res = await query<{ id: number }>(
      `INSERT INTO tracks (slug, name, description, min_uploads_per_month) VALUES ($1, $2, $3, $4) RETURNING id`,
      [t.slug, t.name, t.description, t.min]
    );
    trackIds.push(res.rows[0].id);
  }

  // 3. All 46 Niches + Sub-Niches
  const nicheIdByName: Record<string, number> = {};
  for (const n of ALL_MVP_NICHES) {
    const res = await query<{ id: number }>(
      `INSERT INTO niches (name, slug, category_group) VALUES ($1, $2, $3) RETURNING id`,
      [n.name, slugify(n.name), n.group]
    );
    const nid = res.rows[0].id;
    nicheIdByName[n.name] = nid;
    if (n.subs) {
      for (const s of n.subs) {
        await query(
          `INSERT INTO sub_niches (niche_id, name, slug) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
          [nid, s, slugify(s)]
        );
      }
    }
  }

  // 4. System Settings
  const todayIso = new Date().toISOString().slice(0, 10);
  const settings = [
    {
      key: 'organization_meta',
      value: {
        name: 'GEN V',
        description: 'GEN V is a structured creator community and growth operating system for YouTube creators.',
        type: 'Social Enterprise',
        founder: 'Korede Fagbola',
        coFounder: 'Paul Olaniyi',
        launchDate: 'January 9',
      },
      desc: 'Core GEN V organizational profile',
    },
    { key: 'daily_assignments_count', value: { value: 3 }, desc: 'Number of daily peer creator assignments per active member' },
    { key: 'cooldown_days', value: { value: 30 }, desc: 'Minimum days before the same creator can be reassigned to a member' },
    { key: 'credit_floor', value: { value: -6 }, desc: 'Minimum Reciprocity Ledger balance required to keep receiving inbound assignments' },
    { key: 'warning_hours', value: { value: 24 }, desc: 'Hours past deadline before member transitions to WARNING' },
    { key: 'pause_hours', value: { value: 48 }, desc: 'Hours without outbound action before member transitions to PAUSED and Pod Leader is alerted' },
    { key: 'suspend_days', value: { value: 4 }, desc: 'Days from Warning start before unresolved member transitions to SUSPENDED' },
    { key: 'pod_capacity', value: { value: 40 }, desc: 'Maximum creators per Pod' },
    { key: 'total_pods_target', value: { value: 30 }, desc: 'Total Pods in Tribe (25 active target = 1,000; 30 enrolled = 1,200 buffer)' },
    { key: 'tribe_target_members', value: { value: 1000 }, desc: 'Core monetization cohort milestone target (1,000–1,023 active creators)' },
    { key: 'tribe_enrolled_cap', value: { value: 1200 }, desc: 'Total enrolled cohort capacity across 30 Pods including 200 buffer' },
    { key: 'monthly_fee_ngn', value: { value: 1000 }, desc: 'Monthly GEN V membership subscription in Naira (₦1,000)' },
    { key: 'cycle_days', value: { value: 360 }, desc: 'Operational growth cycle duration in days (360 days)' },
    { key: 'audit_interval_days', value: { value: 90 }, desc: 'Quarterly Pod Channel Policy Audit recurrence in days (90 days)' },
    {
      key: 'automation_controller',
      value: {
        enabled: true,
        pausedByAdmin: false,
        overrideReason: '',
        dailyDistributionEnabled: true,
        accountabilityEnforcementEnabled: true,
        leaderboardSyncEnabled: true,
        quarterlyAuditAlertsEnabled: true,
        lastAutoCycleDate: todayIso,
        lastHeartbeatAt: new Date().toISOString(),
      },
      desc: 'Autonomous Assignment & Accountability Engine supervisor state',
    },
  ];
  for (const s of settings) {
    await query(
      `INSERT INTO system_settings (key, value_json, description) VALUES ($1, $2::jsonb, $3)`,
      [s.key, JSON.stringify(s.value), s.desc]
    );
  }

  // 5. Community Rules & Disclosures (MVP.pdf §3, §8, §21)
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
      `INSERT INTO community_rules (version, section_code, title, body) VALUES ('v1.0', $1, $2, $3)`,
      [r.code, r.title, r.body]
    );
  }

  // 6. Demo Users & Creators (24 rich creators across niches, clearly flagged is_demo = TRUE per §23!)
  const passwordHash = await bcrypt.hash('GenV2026!', 10);

  interface SeedCreator {
    email: string;
    fullName: string;
    displayName: string;
    city: string;
    country: string;
    tz: string;
    phone: string;
    niche: string;
    handle: string;
    channelName: string;
    subs: number;
    watchHours: number;
    shortsViews: number;
    videos: number;
    streak: number;
    roles: string[];
    status: 'ACTIVE' | 'WARNING' | 'PAUSED';
    bio: string;
    podNum: number;
    oauthVerified?: boolean;
    openMentor?: boolean;
  }

  const demoCreators: SeedCreator[] = [
    {
      email: 'creator@genv.africa',
      fullName: 'Tunde Adeyemi',
      displayName: 'Tunde Codes & AI',
      city: 'Ibadan',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348034109921',
      niche: 'Technology',
      handle: '@TundeCodesAI',
      channelName: 'Tunde Codes & AI',
      subs: 247, // 3 away from 250 = Riser! Awesome live demo moment!
      watchHours: 940,
      shortsViews: 48200,
      videos: 29,
      streak: 14,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Breaking down practical AI workflows, coding projects, and budget studio tech for African builders.',
      podNum: 1,
      oauthVerified: true,
      openMentor: false,
    },
    {
      email: 'podleader@genv.africa',
      fullName: 'Chidinma Okafor',
      displayName: 'Naira Smart with Chidinma',
      city: 'Lagos',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348091123401',
      niche: 'Finance',
      handle: '@NairaSmartChidinma',
      channelName: 'Naira Smart with Chidinma',
      subs: 542,
      watchHours: 2310,
      shortsViews: 112000,
      videos: 54,
      streak: 38,
      roles: ['creator', 'pod_leader'],
      status: 'ACTIVE',
      bio: 'Helping young Nigerians build emergency funds, Treasury bill portfolios, and transparent wealth habits.',
      podNum: 1,
      oauthVerified: true,
      openMentor: true,
    },
    {
      email: 'moderator@genv.africa',
      fullName: 'Ibrahim Musa',
      displayName: 'Arewa Chronicles Doc',
      city: 'Abuja',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348056781209',
      niche: 'Documentaries',
      handle: '@ArewaChronicles',
      channelName: 'Arewa Chronicles Documentaries',
      subs: 780,
      watchHours: 3420,
      shortsViews: 185000,
      videos: 46,
      streak: 45,
      roles: ['creator', 'admin_moderator'],
      status: 'ACTIVE',
      bio: 'Mini-documentaries uncovering history, architecture, and unsung innovators across West Africa.',
      podNum: 3,
      oauthVerified: true,
      openMentor: true,
    },
    {
      email: 'admin@genv.africa',
      fullName: 'Korede Fagbola',
      displayName: 'Korede Fagbola | GEN V',
      city: 'Lagos',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348023001000',
      niche: 'Entrepreneurship',
      handle: '@KoredeFagbola',
      channelName: 'Korede Fagbola — Generation Value',
      subs: 1045,
      watchHours: 4680,
      shortsViews: 260000,
      videos: 78,
      streak: 64,
      roles: ['creator', 'pod_leader', 'community_admin'],
      status: 'ACTIVE',
      bio: 'Founder at GEN V (Generation Value). Equipping 1,000+ creators with systems, discipline, and community to win the long game.',
      podNum: 4,
      oauthVerified: true,
      openMentor: true,
    },
    {
      email: 'paul@genv.africa',
      fullName: 'Paul Olaniyi',
      displayName: 'Paul Olaniyi Studio',
      city: 'Ibadan',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348023001001',
      niche: 'Storytelling & podcasts',
      handle: '@PaulOlaniyiStudio',
      channelName: 'Paul Olaniyi — Creator Systems',
      subs: 890,
      watchHours: 3890,
      shortsViews: 194000,
      videos: 62,
      streak: 58,
      roles: ['creator', 'pod_leader'],
      status: 'ACTIVE',
      bio: 'Co-founder at GEN V. Deep-dive conversations on storytelling craft, creative resilience, and purpose-led media.',
      podNum: 2,
      oauthVerified: true,
      openMentor: true,
    },
    {
      email: 'paused@genv.africa',
      fullName: 'Damilola Bakare',
      displayName: 'Dami Street Kitchen',
      city: 'Ibadan',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348130098871',
      niche: 'Food',
      handle: '@DamiStreetKitchen',
      channelName: 'Dami Street Kitchen',
      subs: 164,
      watchHours: 510,
      shortsViews: 39000,
      videos: 19,
      streak: 0,
      roles: ['creator'],
      status: 'PAUSED',
      bio: 'Recreating iconic Nigerian street food on a student budget in 10 minutes or less.',
      podNum: 1,
      oauthVerified: false,
      openMentor: false,
    },
    {
      email: 'amaka@genv.africa',
      fullName: 'Amaka Nwosu',
      displayName: 'Amaka Frames Nollywood',
      city: 'Enugu',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348061124455',
      niche: 'Nollywood & film',
      handle: '@AmakaFrames',
      channelName: 'Amaka Frames — Film & Directing',
      subs: 412,
      watchHours: 1790,
      shortsViews: 94000,
      videos: 34,
      streak: 22,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Cinematography breakdowns, indie short films, and behind-the-scenes directing diaries.',
      podNum: 1,
      oauthVerified: true,
      openMentor: true,
    },
    {
      email: 'seyi@genv.africa',
      fullName: 'Seyi Ogunleye',
      displayName: 'Seyi Skits & Satire',
      city: 'Lagos',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348073345566',
      niche: 'Comedy & skits',
      handle: '@SeyiSatire',
      channelName: 'Seyi Satire Studio',
      subs: 628,
      watchHours: 2450,
      shortsViews: 320000,
      videos: 71,
      streak: 31,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Sharp 4-minute workplace and Lagos traffic comedy sketches shot on a single mirrorless camera.',
      podNum: 1,
      oauthVerified: false,
      openMentor: false,
    },
    {
      email: 'zainab@genv.africa',
      fullName: 'Zainab Bello',
      displayName: 'Glow Science with Zee',
      city: 'Abuja',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348089912233',
      niche: 'Beauty',
      handle: '@GlowScienceZee',
      channelName: 'Glow Science with Zee',
      subs: 319,
      watchHours: 1120,
      shortsViews: 78000,
      videos: 28,
      streak: 19,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Evidence-based skincare for melanin-rich skin in humid climates without breaking the bank.',
      podNum: 1,
      oauthVerified: true,
    },
    {
      email: 'kemi@genv.africa',
      fullName: 'Kemi Adebayo',
      displayName: 'AgriWealth with Kemi',
      city: 'Abeokuta',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348102234455',
      niche: 'Agriculture',
      handle: '@AgriWealthKemi',
      channelName: 'AgriWealth Farms & Systems',
      subs: 515,
      watchHours: 2190,
      shortsViews: 66000,
      videos: 41,
      streak: 27,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Documenting real numbers from our 5-acre cassava, plantain, and greenhouse pepper farm.',
      podNum: 2,
      oauthVerified: true,
      openMentor: true,
    },
    {
      email: 'nonso@genv.africa',
      fullName: 'Nonso Eze',
      displayName: 'Afrobeats Lab with Nonso',
      city: 'Port Harcourt',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348123459988',
      niche: 'Music',
      handle: '@AfrobeatsLabNonso',
      channelName: 'Afrobeats Production Lab',
      subs: 388,
      watchHours: 1460,
      shortsViews: 141000,
      videos: 39,
      streak: 16,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Deconstructing Afrobeats drum bounce, vocal mixing, and bedroom studio acoustics.',
      podNum: 2,
      oauthVerified: false,
    },
    {
      email: 'femi@genv.africa',
      fullName: 'Femi Adesina',
      displayName: 'Solar & Home DIY NG',
      city: 'Ibadan',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348145567788',
      niche: 'Home & DIY',
      handle: '@SolarHomeDIYNG',
      channelName: 'Solar & Power DIY Nigeria',
      subs: 762,
      watchHours: 3610,
      shortsViews: 88000,
      videos: 52,
      streak: 42,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Testing lithium inverters, solar panels, and practical home setups so creators never lose power mid-edit.',
      podNum: 2,
      oauthVerified: true,
      openMentor: true,
    },
    {
      email: 'halima@genv.africa',
      fullName: 'Halima Sadiq',
      displayName: 'Study & STEM with Halima',
      city: 'Kano',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348156678899',
      niche: 'Education',
      handle: '@STEMWithHalima',
      channelName: 'STEM & Scholarships with Halima',
      subs: 295,
      watchHours: 1090,
      shortsViews: 63000,
      videos: 31,
      streak: 15,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Mathematics intuition, global scholarship walkthroughs, and focused study routines.',
      podNum: 2,
      oauthVerified: true,
    },
    {
      email: 'tobi@genv.africa',
      fullName: 'Tobi Williams',
      displayName: 'Lagos Calisthenics',
      city: 'Lagos',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348167789900',
      niche: 'Fitness',
      handle: '@LagosCalisthenics',
      channelName: 'Lagos Calisthenics & Mobility',
      subs: 198,
      watchHours: 640,
      shortsViews: 92000,
      videos: 26,
      streak: 11,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Zero-equipment strength progressions for busy creators who sit at editing desks all day.',
      podNum: 2,
      oauthVerified: true,
    },
    {
      email: 'adaeze@genv.africa',
      fullName: 'Adaeze Obi',
      displayName: 'Spoken Soul Adaeze',
      city: 'Owerri',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348178890011',
      niche: 'Spoken word & poetry',
      handle: '@SpokenSoulAdaeze',
      channelName: 'Spoken Soul Visual Poetry',
      subs: 142,
      watchHours: 430,
      shortsViews: 54000,
      videos: 18,
      streak: 9,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Cinematic spoken word pieces exploring hope, identity, and everyday grace.',
      podNum: 3,
      oauthVerified: false,
    },
    {
      email: 'bola@genv.africa',
      fullName: 'Bola Tinubu-Cole',
      displayName: 'Remote Career Playbook',
      city: 'Lagos',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348189901122',
      niche: 'Career & jobs',
      handle: '@RemoteCareerPlaybook',
      channelName: 'Remote Career Playbook Africa',
      subs: 475,
      watchHours: 1980,
      shortsViews: 81000,
      videos: 37,
      streak: 25,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Landing global remote product, design, and engineering roles from Nigeria.',
      podNum: 3,
      oauthVerified: true,
      openMentor: true,
    },
    {
      email: 'uche@genv.africa',
      fullName: 'Uche Okonkwo',
      displayName: 'Mobile Cine Rig Uche',
      city: 'Asaba',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348039987766',
      niche: 'Photography & videography',
      handle: '@MobileCineUche',
      channelName: 'Mobile Cine Rig & Color',
      subs: 685,
      watchHours: 2940,
      shortsViews: 138000,
      videos: 49,
      streak: 34,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Turning smartphones into cinema cameras with affordable lighting, audio, and DaVinci Resolve grading.',
      podNum: 3,
      oauthVerified: true,
      openMentor: true,
    },
    {
      email: 'yinka@genv.africa',
      fullName: 'Yinka Lawal',
      displayName: 'Web3 Clarity NG',
      city: 'Lagos',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348054432211',
      niche: 'Crypto & web3',
      handle: '@Web3ClarityNG',
      channelName: 'Web3 Clarity & Onchain Safety',
      subs: 220,
      watchHours: 780,
      shortsViews: 44000,
      videos: 24,
      streak: 2,
      roles: ['creator'],
      status: 'WARNING',
      bio: 'No-hype blockchain literacy, wallet security, and stablecoin payment rails explained clearly.',
      podNum: 3,
      oauthVerified: true,
    },
    {
      email: 'kwame@genv.africa',
      fullName: 'Kwame Mensah',
      displayName: 'Accra to Lagos Tech',
      city: 'Accra',
      country: 'Ghana',
      tz: 'Africa/Accra',
      phone: '+233244119988',
      niche: 'Reviews & unboxing',
      handle: '@AccraToLagosTech',
      channelName: 'Accra to Lagos Tech Reviews',
      subs: 530,
      watchHours: 2210,
      shortsViews: 109000,
      videos: 45,
      streak: 29,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Real-world African durability tests on microphones, laptops, power stations, and phones.',
      podNum: 4,
      oauthVerified: true,
    },
    {
      email: 'temi@genv.africa',
      fullName: 'Temi Alabi',
      displayName: 'Mindful Creator Lab',
      city: 'London',
      country: 'United Kingdom',
      tz: 'Europe/London',
      phone: '+447700900412',
      niche: 'Diaspora life',
      handle: '@TemiDiasporaNotes',
      channelName: 'Temi Alabi — Diaspora & Clarity',
      subs: 356,
      watchHours: 1410,
      shortsViews: 72000,
      videos: 32,
      streak: 18,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Navigating career transitions, creative community, and Nigerian roots in the diaspora.',
      podNum: 4,
      oauthVerified: true,
    },
    {
      email: 'gbenga@genv.africa',
      fullName: 'Gbenga Afolabi',
      displayName: 'Pitchside Tactical NG',
      city: 'Lagos',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348027765544',
      niche: 'Sports',
      handle: '@PitchsideTacticalNG',
      channelName: 'Pitchside Tactical Football',
      subs: 440,
      watchHours: 1680,
      shortsViews: 155000,
      videos: 58,
      streak: 21,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Tactical whiteboard breakdowns of Nigerian talents in Europe and AFCON storylines.',
      podNum: 4,
      oauthVerified: true,
    },
    {
      email: 'ifunanya@genv.africa',
      fullName: 'Ifunanya Okeke',
      displayName: 'Side Hustle Blueprint NG',
      city: 'Enugu',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348098876655',
      niche: 'Hustle & side income',
      handle: '@SideHustleBlueprintNG',
      channelName: 'Digital Side Income with Ify',
      subs: 274,
      watchHours: 990,
      shortsViews: 69000,
      videos: 27,
      streak: 12,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Transparent experiments building freelance copywriting, Notion templates, and YouTube income.',
      podNum: 4,
      oauthVerified: true,
    },
    {
      email: 'esther@genv.africa',
      fullName: 'Esther Danjuma',
      displayName: 'Grace & Grit Mornings',
      city: 'Jos',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348065543322',
      niche: 'Faith',
      handle: '@GraceAndGritEsther',
      channelName: 'Grace & Grit with Esther',
      subs: 610,
      watchHours: 2760,
      shortsViews: 118000,
      videos: 50,
      streak: 36,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Weekly reflections on faith, creative stewardship, and staying anchored while building.',
      podNum: 1,
      oauthVerified: true,
    },
    {
      email: 'kunle@genv.africa',
      fullName: 'Kunle Fasanya',
      displayName: 'UI Craft with Kunle',
      city: 'Ibadan',
      country: 'Nigeria',
      tz: 'Africa/Lagos',
      phone: '+2348112239900',
      niche: 'Art & design',
      handle: '@UICraftKunle',
      channelName: 'UI & Brand Design with Kunle',
      subs: 118,
      watchHours: 390,
      shortsViews: 31000,
      videos: 16,
      streak: 8,
      roles: ['creator'],
      status: 'ACTIVE',
      bio: 'Redesigning African fintech apps, YouTube thumbnails, and brand identities live in Figma.',
      podNum: 2,
      oauthVerified: true,
    },
  ];

  // Create 30 Pods structure (4 active populated pods + remaining pods staged in Cohort 1 blueprint)
  const podDefinitions = [
    {
      num: 1,
      name: 'Pod 01 — Lagos Vanguard',
      desc: 'High-accountability cross-niche pod blending Tech, Finance, Film, Comedy, Food & Beauty.',
      whatsapp: 'https://chat.whatsapp.com/GenVPod01LagosVanguard',
      niches: ['Technology', 'Finance', 'Nollywood & film', 'Comedy & skits', 'Beauty'],
    },
    {
      num: 2,
      name: 'Pod 02 — Ibadan Signal',
      desc: 'Builders focused on Storytelling, Agriculture, Solar DIY, Music Production, Design & STEM.',
      whatsapp: 'https://chat.whatsapp.com/GenVPod02IbadanSignal',
      niches: ['Storytelling & podcasts', 'Agriculture', 'Home & DIY', 'Music', 'Education'],
    },
    {
      num: 3,
      name: 'Pod 03 — Abuja Storycraft',
      desc: 'Narrative-first pod across Documentaries, Filmmaking, Spoken Word, Career & Web3.',
      whatsapp: 'https://chat.whatsapp.com/GenVPod03AbujaStorycraft',
      niches: ['Documentaries', 'Photography & videography', 'Spoken word & poetry', 'Career & jobs', 'Crypto & web3'],
    },
    {
      num: 4,
      name: 'Pod 04 — Pan-African Builders',
      desc: 'Cross-border creators spanning Entrepreneurship, Tech Reviews, Diaspora, Sports & Digital Hustle.',
      whatsapp: 'https://chat.whatsapp.com/GenVPod04PanAfrican',
      niches: ['Entrepreneurship', 'Reviews & unboxing', 'Diaspora life', 'Sports', 'Hustle & side income'],
    },
  ];

  const podIdByNum: Record<number, string> = {};
  for (const pd of podDefinitions) {
    const res = await query<{ id: string }>(
      `INSERT INTO pods (pod_number, name, description, capacity, whatsapp_link, focus_niches, last_policy_audit_at, next_policy_audit_due_at, last_policy_audit_notes)
       VALUES ($1, $2, $3, 40, $4, $5::jsonb, NOW() - INTERVAL '14 days', NOW() + INTERVAL '76 days', 'Quarterly audit clear: all pod channels comply with the GEN V Rulebook.')
       RETURNING id`,
      [pd.num, pd.name, pd.desc, pd.whatsapp, JSON.stringify(pd.niches)]
    );
    podIdByNum[pd.num] = res.rows[0].id;
  }

  // Also pre-provision Pods 05–30 in the 30-Pod (1,200 capacity) Tribe architecture so Admin Pods view reflects the real 30-pod system
  for (let pNum = 5; pNum <= 30; pNum++) {
    const label = `Pod ${String(pNum).padStart(2, '0')} — Cohort Wave ${pNum <= 15 ? 'A' : 'B'}`;
    await query(
      `INSERT INTO pods (pod_number, name, description, capacity, whatsapp_link, focus_niches, is_active)
       VALUES ($1, $2, 'Ready for incoming Cohort 1 creator waves (40-member pod slot).', 40, $3, $4::jsonb, $5)`,
      [
        pNum,
        label,
        `https://chat.whatsapp.com/GenVPod${String(pNum).padStart(2, '0')}`,
        JSON.stringify(['Technology', 'Education', 'Entertainment', 'Business', 'Lifestyle vlogs']),
        pNum <= 6, // Pods 1-6 active open right now, 7-30 staged
      ]
    );
  }

  const userIdByEmail: Record<string, string> = {};
  const channelIdByEmail: Record<string, string> = {};

  for (let i = 0; i < demoCreators.length; i++) {
    const c = demoCreators[i];
    const uRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, email_verified, is_demo, last_login_at)
       VALUES ($1, $2, TRUE, TRUE, NOW() - ($3::int || ' hours')::interval)
       RETURNING id`,
      [c.email, passwordHash, i * 2]
    );
    const uid = uRes.rows[0].id;
    userIdByEmail[c.email] = uid;

    for (const rSlug of c.roles) {
      await query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)`, [uid, roleMap[rSlug]]);
    }

    await query(
      `INSERT INTO profiles (
         user_id, full_name, display_name, country, city, timezone, bio,
         phone_encrypted, adult_confirmed, ndpa_consent, ndpa_consent_at,
         terms_accepted, terms_accepted_at, onboarding_step, onboarding_completed
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7,
         $8, TRUE, TRUE, NOW() - INTERVAL '30 days',
         TRUE, NOW() - INTERVAL '30 days', 5, TRUE
       )`,
      [uid, c.fullName, c.displayName, c.country, c.city, c.tz, c.bio, encryptAtRest(c.phone)]
    );

    const nicheId = nicheIdByName[c.niche] || nicheIdByName['Technology'];
    const trackId = trackIds[i % trackIds.length];
    const rank = computeRankFromSubscribers(c.subs);
    const initialReciprocity = c.status === 'PAUSED' ? -2 : 4 + (i % 7);

    await query(
      `INSERT INTO creator_profiles (
         user_id, track_id, primary_niche_id, posting_frequency_monthly,
         member_status, warning_started_at, paused_at, pause_reason, warnings_90d_count,
         current_streak, longest_streak, reciprocity_balance, current_rank,
         membership_status, membership_approved_at, target_completion_date,
         open_to_collab, open_to_mentor
       ) VALUES (
         $1, $2, $3, $4,
         $5, $6, $7, $8, $9,
         $10, $11, $12, $13,
         'ACTIVE', NOW() - INTERVAL '45 days', CURRENT_DATE + INTERVAL '315 days',
         TRUE, $14
       )`,
      [
        uid,
        trackId,
        nicheId,
        4 + (i % 3),
        c.status,
        c.status !== 'ACTIVE' ? new Date(Date.now() - 52 * 3600 * 1000).toISOString() : null,
        c.status === 'PAUSED' ? new Date(Date.now() - 4 * 3600 * 1000).toISOString() : null,
        c.status === 'PAUSED'
          ? 'No required outbound actions completed for 48 hours. Complete your 3 pending outbound assignments below to restore ACTIVE status immediately.'
          : null,
        c.status === 'PAUSED' ? 2 : c.status === 'WARNING' ? 1 : 0,
        c.streak,
        Math.max(c.streak, 18),
        initialReciprocity,
        rank,
        Boolean(c.openMentor),
      ]
    );

    await query(
      `INSERT INTO creator_niches (user_id, niche_id, is_primary) VALUES ($1, $2, TRUE)`,
      [uid, nicheId]
    );

    const baselineSubs = Math.max(12, c.subs - (95 + (i % 60)));
    await query(
      `INSERT INTO creator_goals (
         user_id, baseline_subscribers, target_subscribers, baseline_watch_hours,
         target_watch_hours, baseline_shorts_views, baseline_videos_count,
         monthly_upload_goal, target_date, personal_why
       ) VALUES ($1, $2, 1000, $3, 4000, $4, $5, $6, CURRENT_DATE + INTERVAL '315 days', $7)`,
      [
        uid,
        baselineSubs,
        Math.max(40, c.watchHours - 380),
        Math.max(2000, c.shortsViews - 24000),
        Math.max(4, c.videos - 8),
        4 + (i % 3),
        'Unlock YouTube Partner monetization within 360 days while building real authority in my niche.',
      ]
    );

    const chRes = await query<{ id: string }>(
      `INSERT INTO youtube_channels (
         user_id, channel_id, channel_url, channel_name, channel_handle,
         description, category, verification_mode, verification_status,
         oauth_token_encrypted, subscribers_count, watch_hours, shorts_views, videos_count
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8, 'VERIFIED',
         $9, $10, $11, $12, $13
       ) RETURNING id`,
      [
        uid,
        `UC_GENV_DEMO_${String(i + 1).padStart(4, '0')}`,
        `https://www.youtube.com/${c.handle}`,
        c.channelName,
        c.handle,
        c.bio,
        c.niche,
        c.oauthVerified ? 'OAUTH_API' : 'MANUAL_ADMIN',
        c.oauthVerified ? encryptAtRest(`demo-oauth-refresh-token-${uid}`) : null,
        c.subs,
        c.watchHours,
        c.shortsViews,
        c.videos,
      ]
    );
    channelIdByEmail[c.email] = chRes.rows[0].id;

    // Pod placement
    const podId = podIdByNum[c.podNum];
    const isLeader =
      (c.email === 'podleader@genv.africa' && c.podNum === 1) ||
      (c.email === 'paul@genv.africa' && c.podNum === 2) ||
      (c.email === 'moderator@genv.africa' && c.podNum === 3) ||
      (c.email === 'admin@genv.africa' && c.podNum === 4);

    await query(
      `INSERT INTO pod_members (pod_id, user_id, role_in_pod, flagged_inactive, flag_note)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        podId,
        uid,
        isLeader ? 'POD_LEADER' : 'MEMBER',
        c.status === 'PAUSED',
        c.status === 'PAUSED' ? 'Missed 48h outbound window; reached out via WhatsApp.' : null,
      ]
    );

    if (isLeader) {
      await query(`UPDATE pods SET leader_user_id = $2 WHERE id = $1`, [podId, uid]);
    }

    // Rule acceptance & ₦1,000 subscription payment record
    await query(
      `INSERT INTO rule_acceptances (user_id, rule_version, accepted_username, accepted_at)
       VALUES ($1, 'v1.0', $2, NOW() - INTERVAL '30 days')`,
      [uid, c.displayName]
    );

    await query(
      `INSERT INTO subscription_payments (user_id, amount_ngn, provider, reference, status)
       VALUES ($1, 1000, 'DEMO_GRANT', $2, 'PAID')`,
      [uid, `GENV-SUB-2026-${String(i + 1).padStart(4, '0')}`]
    );

    // Reciprocity ledger seed
    await query(
      `INSERT INTO reciprocity_ledger (user_id, delta, balance_after, entry_type, description)
       VALUES ($1, $2, $2, 'INITIAL_SEED', 'Cohort 1 cumulative verified reciprocity balance')`,
      [uid, initialReciprocity]
    );

    // Analytics + 12 historical snapshots for smooth growth curve
    const gainedTotal = c.subs - baselineSubs;
    const gained30d = Math.min(gainedTotal, 84 + (i % 15));
    const completionPct = c.status === 'PAUSED' ? 62.5 : c.status === 'WARNING' ? 81.0 : 96.5;

    await query(
      `INSERT INTO analytics (
         user_id, current_subscribers, subscribers_gained_30d, subscribers_gained_total,
         watch_hours_total, watch_hours_30d, shorts_views_total,
         videos_published_total, videos_published_30d, completion_rate_pct
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        uid,
        c.subs,
        gained30d,
        gainedTotal,
        c.watchHours,
        Math.round(c.watchHours * 0.28),
        c.shortsViews,
        c.videos,
        4 + (i % 3),
        completionPct,
      ]
    );

    for (let snapIdx = 11; snapIdx >= 0; snapIdx--) {
      const daysAgo = snapIdx * 3;
      const snapSubs = Math.max(baselineSubs, c.subs - snapIdx * 8);
      const snapWatch = Math.max(20, c.watchHours - snapIdx * 32);
      await query(
        `INSERT INTO analytics_snapshots (user_id, snapshot_date, subscribers, watch_hours, shorts_views, videos_count, daily_actions_completed)
         VALUES ($1, (CURRENT_DATE - ($2::int || ' days')::interval)::date, $3, $4, $5, $6, 3)
         ON CONFLICT DO NOTHING`,
        [uid, daysAgo, snapSubs, snapWatch, Math.max(1000, c.shortsViews - snapIdx * 2500), Math.max(1, c.videos - Math.floor(snapIdx / 2))]
      );
    }

    // Weekly commitment
    const wkCompleted = c.status === 'PAUSED' ? 6 : c.status === 'WARNING' ? 11 : 16;
    await query(
      `INSERT INTO commitments (
         user_id, week_start, daily_actions_target, daily_actions_completed,
         videos_target, videos_published, completion_pct, status
       ) VALUES (
         $1, date_trunc('week', CURRENT_DATE)::date, 21, $2,
         1, $3, $4, $5
       )`,
      [
        uid,
        wkCompleted,
        c.status === 'PAUSED' ? 0 : 1,
        Number(((wkCompleted / 21) * 100).toFixed(2)),
        c.status === 'ACTIVE' ? 'ON_TRACK' : 'AT_RISK',
      ]
    );

    // Sync milestones & award initial badges
    await syncMilestonesAndRank(uid, c.subs);
    if (c.streak >= 7) {
      await query(
        `INSERT INTO achievements (user_id, badge_slug, badge_name, badge_description)
         VALUES ($1, 'streak_7', '7-Day Consistency Flame', 'Completed all 3 daily creator actions for 7 consecutive days.')
         ON CONFLICT DO NOTHING`,
        [uid]
      );
    }
    if (c.streak >= 30) {
      await query(
        `INSERT INTO achievements (user_id, badge_slug, badge_name, badge_description)
         VALUES ($1, 'streak_30', '30-Day Iron Builder', 'Unbroken 30-day peer growth & publishing consistency streak.')
         ON CONFLICT DO NOTHING`,
        [uid]
      );
      await query(
        `INSERT INTO achievements (user_id, badge_slug, badge_name, badge_description)
         VALUES ($1, 'zero_warnings_90d', 'Zero Warnings Quarter', 'Maintained spotless community accountability with zero warnings.')
         ON CONFLICT DO NOTHING`,
        [uid]
      );
    }
    await query(
      `INSERT INTO achievements (user_id, badge_slug, badge_name, badge_description)
       VALUES ($1, 'first_upload_on_time', 'First Scheduled Upload', 'Published monthly flagship video on schedule.')
       ON CONFLICT DO NOTHING`,
      [uid]
    );
  }

  // 7. Seed Today's Assignments specifically crafted for awesome live demo UX:
  // For Demo Creator (creator@genv.africa — Tunde): 1 VERIFIED today + 2 PENDING today so user sees "1 / 3 Daily Actions Completed" and can complete the remaining 2 live!
  const todayStr = new Date().toISOString().slice(0, 10);
  const lagosDeadline = computeEndOfDayForTimezone(todayStr, 'Africa/Lagos');
  const tundeId = userIdByEmail['creator@genv.africa'];
  const chidinmaId = userIdByEmail['podleader@genv.africa'];
  const ibrahimId = userIdByEmail['moderator@genv.africa'];
  const koredeId = userIdByEmail['admin@genv.africa'];
  const seyiId = userIdByEmail['seyi@genv.africa'];
  const nonsoId = userIdByEmail['nonso@genv.africa'];
  const damiId = userIdByEmail['paused@genv.africa'];

  const tundeTargets = [
    { email: 'kwame@genv.africa', reason: 'NICHE_ADJACENT', status: 'VERIFIED' },
    { email: 'amaka@genv.africa', reason: 'POD_CROSS_POLLINATION', status: 'PENDING' },
    { email: 'femi@genv.africa', reason: 'FAIR_ROTATION', status: 'PENDING' },
  ];

  for (let idx = 0; idx < tundeTargets.length; idx++) {
    const t = tundeTargets[idx];
    const targetUid = userIdByEmail[t.email];
    const targetChId = channelIdByEmail[t.email];
    const aIns = await query<{ id: string }>(
      `INSERT INTO assignments (
         cycle_date, slot_number, subscriber_user_id, target_user_id, target_channel_id,
         match_reason, status, opened_channel, watched_sample, left_comment, deadline_utc, completed_at
       ) VALUES ($1::date, $2, $3, $4, $5, $6, $7, $8, $8, $8, $9::timestamptz, $10)
       RETURNING id`,
      [
        todayStr,
        idx + 1,
        tundeId,
        targetUid,
        targetChId,
        t.reason,
        t.status,
        t.status === 'VERIFIED',
        lagosDeadline,
        t.status === 'VERIFIED' ? new Date(Date.now() - 2 * 3600 * 1000).toISOString() : null,
      ]
    );
    if (t.status === 'VERIFIED') {
      await query(
        `INSERT INTO verification_records (assignment_id, method, proof_reference, watched_video_title, comment_excerpt, status, reviewed_at)
         VALUES ($1, 'YOUTUBE_OAUTH_API', 'OAuth Subscription Confirmed', 'Best Budget Wireless Mics for Creators in 2026', 'Super clean audio comparison at 03:15 — subscribed!', 'APPROVED', NOW() - INTERVAL '2 hours')`,
        [aIns.rows[0].id]
      );
    }
  }

  // Central Verification System handles verification automatically; seed verified peer actions cleanly
  const verifiedPeer1 = await query<{ id: string }>(
    `INSERT INTO assignments (
       cycle_date, slot_number, subscriber_user_id, target_user_id, target_channel_id,
       match_reason, status, opened_channel, watched_sample, left_comment, deadline_utc, completed_at
     ) VALUES ($1::date, 1, $2, $3, $4, 'POD_CROSS_POLLINATION', 'VERIFIED', TRUE, TRUE, TRUE, $5::timestamptz, NOW() - INTERVAL '45 minutes')
     RETURNING id`,
    [todayStr, seyiId, tundeId, channelIdByEmail['creator@genv.africa'], lagosDeadline]
  );
  await query(
    `INSERT INTO verification_records (assignment_id, method, proof_reference, watched_video_title, comment_excerpt, status, reviewed_at)
     VALUES ($1, 'YOUTUBE_OAUTH_API', 'Verified centrally via YouTube subscription check', 'Building Local AI Agents on a Budget Laptop', 'Clear breakdown of prompt caching!', 'APPROVED', NOW() - INTERVAL '45 minutes')`,
    [verifiedPeer1.rows[0].id]
  );

  const verifiedPeer2 = await query<{ id: string }>(
    `INSERT INTO assignments (
       cycle_date, slot_number, subscriber_user_id, target_user_id, target_channel_id,
       match_reason, status, opened_channel, watched_sample, left_comment, deadline_utc, completed_at
     ) VALUES ($1::date, 2, $2, $3, $4, 'FAIR_ROTATION', 'VERIFIED', TRUE, FALSE, FALSE, $5::timestamptz, NOW() - INTERVAL '25 minutes')
     RETURNING id`,
    [todayStr, nonsoId, chidinmaId, channelIdByEmail['podleader@genv.africa'], lagosDeadline]
  );
  await query(
    `INSERT INTO verification_records (assignment_id, method, proof_reference, status, reviewed_at)
     VALUES ($1, 'YOUTUBE_OAUTH_API', 'Verified centrally via YouTube subscription check', 'APPROVED', NOW() - INTERVAL '25 minutes')`,
    [verifiedPeer2.rows[0].id]
  );

  // Give Chidinma (Demo Pod Leader) & Korede (Demo Admin) 3 daily assignments as well
  for (const leaderEmail of ['podleader@genv.africa', 'admin@genv.africa', 'paused@genv.africa']) {
    const subUid = userIdByEmail[leaderEmail];
    const peers = ['kemi@genv.africa', 'uche@genv.africa', 'bola@genv.africa'];
    for (let s = 0; s < 3; s++) {
      const pEmail = peers[s];
      await query(
        `INSERT INTO assignments (
           cycle_date, slot_number, subscriber_user_id, target_user_id, target_channel_id,
           match_reason, status, deadline_utc
         ) VALUES ($1::date, $2, $3, $4, $5, 'NICHE_ADJACENT', $6, $7::timestamptz)`,
        [
          todayStr,
          s + 1,
          subUid,
          userIdByEmail[pEmail],
          channelIdByEmail[pEmail],
          leaderEmail === 'paused@genv.africa' ? 'EXPIRED' : s === 0 ? 'VERIFIED' : 'PENDING',
          lagosDeadline,
        ]
      );
    }
  }

  // Record status history for paused & warning demo members
  await query(
    `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by)
     VALUES
       ($1, 'ACTIVE', 'WARNING', 'Missed daily 11:59 PM deadline by 24 hours', 'AUTOMATION_ENGINE'),
       ($1, 'WARNING', 'PAUSED', 'No outbound completions for 48 hours; Pod Leader notified for WhatsApp check-in', 'AUTOMATION_ENGINE'),
       ($2, 'ACTIVE', 'WARNING', '1 unfulfilled daily assignment past 24-hour window', 'AUTOMATION_ENGINE')`,
    [damiId, userIdByEmail['yinka@genv.africa']]
  );

  // 8. Beyond Subscriber Growth — Training Programmes, Conferences/Workshops, Mentorship/Collabs, Challenges & Discussions!
  const programs = [
    {
      title: 'The First 30 Seconds: High-Retention Hook & Storytelling Architecture',
      category: 'Storytelling & Retention',
      level: 'Core Curriculum',
      mins: 65,
      instructor: 'Paul Olaniyi',
      role: 'Co-Founder, GEN V & Narrative Producer',
      summary: 'Turn 40-view uploads into binge-worthy episodes by aligning your title promise, visual cold-open, and 3-act story tension.',
      modules: [
        'Packaging Before Filming: Writing 3 Title + Thumbnail Hypotheses',
        'The 15-Second Visual Proof Hook (Zero Throat-Clearing)',
        'Mid-Video Pattern Interrupts & Open Loops',
        'End-Screen Bridge: Turning 1 View into 3 Session Views',
      ],
      enrolled: 318,
    },
    {
      title: 'Naira-Smart Production: Crisp Audio & Studio Lighting on a Tight Budget',
      category: 'Production & Gear',
      level: 'Practical Studio',
      mins: 50,
      instructor: 'Uche Okonkwo',
      role: 'Cinematographer & Trailblazer Creator',
      summary: 'Stop burning ₦40,000 on generator fuel for muddy footage. Build a rechargeable LED + clean lapel mic workflow that looks like cinema.',
      modules: [
        'Window + Rechargeable Cob Light Key/Rim Setup',
        'Treating Room Echo with Everyday Household Materials',
        'Smartphone 24fps Manual Exposure & White Balance Lock',
        'Battery-First Shooting Workflow for Zero Power Interruptions',
      ],
      enrolled: 274,
    },
    {
      title: 'CTR Thumbnail Lab: Psychology of Clicks Without Clickbait',
      category: 'Packaging & Design',
      level: 'All Creators',
      mins: 45,
      instructor: 'Kunle Fasanya & Korede Fagbola',
      role: 'Brand Designer & GEN V Founder',
      summary: 'Master the 3-element rule, mobile squint test, and curiosity-gap contrast so peer and organic impressions convert above 7% CTR.',
      modules: [
        'Why Busy Canva Flyers Fail on YouTube Mobile Home',
        '3 Focal Points Max: Face/Object, Context, Curiosity Gap',
        'Running A/B Thumbnail Tests Inside YouTube Studio',
      ],
      enrolled: 402,
    },
    {
      title: 'Monetizing Before & Beyond 1,000 Subscribers',
      category: 'Monetization & Brand Deals',
      level: 'Growth Strategy',
      mins: 75,
      instructor: 'Chidinma Okafor',
      role: 'Pod 01 Leader & Finance Creator',
      summary: 'AdSense is only layer one. Position your channel for sponsorships, digital products, consulting leads, and affiliate partnerships.',
      modules: [
        'Calculating Your True Watch-Hour & RPM Trajectory',
        'Building a 1-Page Creator Media Kit at 500 Subscribers',
        'Pricing Nigerian & Global Brand Integrations Confidently',
        'Turning Engaged Viewers into Owned Newsletter & Product Buyers',
      ],
      enrolled: 289,
    },
  ];

  for (const pr of programs) {
    const pRes = await query<{ id: string }>(
      `INSERT INTO training_programs (title, category, level, duration_minutes, instructor_name, instructor_role, summary, modules_json, enrolled_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
       RETURNING id`,
      [pr.title, pr.category, pr.level, pr.mins, pr.instructor, pr.role, pr.summary, JSON.stringify(pr.modules), pr.enrolled]
    );
    await query(
      `INSERT INTO program_enrollments (program_id, user_id, completed_modules, progress_pct)
       VALUES ($1, $2, $3::jsonb, 50)`,
      [pRes.rows[0].id, tundeId, JSON.stringify([0, 1])]
    );
  }

  const eventsData = [
    {
      title: 'GEN V Cohort 1 Grand Kickoff & Creator Summit (Hybrid: Lagos + Live Stream)',
      type: 'PHYSICAL_CONFERENCE',
      loc: 'Zone Tech Park, Gbagada, Lagos + GEN V Virtual Stage',
      city: 'Lagos & Virtual',
      daysFromNow: 12,
      host: 'Korede Fagbola & Paul Olaniyi',
      cap: 1200,
      rsvp: 648,
      desc: 'Flagship physical and virtual conference uniting GEN V creators across all 30 Pods for keynote sessions, live channel teardowns, pod meetups, and collaboration speed-networking.',
      featured: true,
    },
    {
      title: 'Ibadan Creators Physical Production Workshop & Gear Swap',
      type: 'WORKSHOP',
      loc: 'Ibadan Civic Innovation Hub, Bodija, Ibadan',
      city: 'Ibadan, Oyo State',
      daysFromNow: 5,
      host: 'Paul Olaniyi & Femi Adesina',
      cap: 120,
      rsvp: 84,
      desc: 'Hands-on lighting, framing, solar studio backup setups, and batch-filming 4 episodes in one afternoon with fellow Oyo State creators.',
      featured: true,
    },
    {
      title: 'Live Thumbnail & First-60-Seconds Critique Masterclass',
      type: 'MASTERCLASS',
      loc: 'GEN V Virtual Amphitheatre (Google Meet / YouTube Live)',
      city: 'Virtual',
      daysFromNow: 3,
      host: 'Amaka Nwosu & Uche Okonkwo',
      cap: 500,
      rsvp: 230,
      desc: 'Submit your upcoming unpublished video hook and thumbnail for constructive live creator-to-creator feedback before hitting publish.',
      featured: false,
    },
    {
      title: 'Pan-African Creator Monetization & Tax/NDPA Compliance Virtual Conference',
      type: 'VIRTUAL_CONFERENCE',
      loc: 'GEN V Virtual Mainstage',
      city: 'Virtual / Pan-African',
      daysFromNow: 21,
      host: 'Chidinma Okafor & Guest Media Counsel',
      cap: 1000,
      rsvp: 412,
      desc: 'Deep dive into YouTube Partner Program payout rails, USD domiciliary accounts, brand contracts, copyright safety, and creator legal fundamentals.',
      featured: false,
    },
  ];

  for (const ev of eventsData) {
    const eRes = await query<{ id: string }>(
      `INSERT INTO events (title, event_type, location_or_link, city, starts_at, ends_at, host_name, capacity, rsvp_count, description, is_featured)
       VALUES ($1, $2, $3, $4, NOW() + ($5::int || ' days')::interval, NOW() + ($5::int || ' days')::interval + INTERVAL '3 hours', $6, $7, $8, $9, $10)
       RETURNING id`,
      [ev.title, ev.type, ev.loc, ev.city, ev.daysFromNow, ev.host, ev.cap, ev.rsvp, ev.desc, ev.featured]
    );
    if (ev.featured) {
      await query(`INSERT INTO event_rsvps (event_id, user_id, status) VALUES ($1, $2, 'GOING')`, [eRes.rows[0].id, tundeId]);
    }
  }

  // Collaborations & Mentorship Exchange
  const collabsData = [
    {
      uid: chidinmaId,
      type: 'MENTORSHIP_OFFER',
      title: 'Office Hours: Scripting & Structuring Educational/Finance Videos That Hold 55%+ Retention',
      niche: 'Finance',
      loc: 'Virtual (Weekly 45-min Group Circle)',
      desc: 'Offering 4 mentorship slots this month for Seed & Spark rank creators who want hands-on review of their scripts before shooting.',
      spots: 4,
    },
    {
      uid: userIdByEmail['uche@genv.africa'],
      type: 'MENTORSHIP_OFFER',
      title: 'Smartphone Color Grading & Audio Cleanup Clinic',
      niche: 'Photography & videography',
      loc: 'Remote / Discord & WhatsApp',
      desc: 'Send me a 30-second raw clip from your phone and I will walk you through lighting tweaks and free DaVinci Resolve EQ settings.',
      spots: 5,
    },
    {
      uid: tundeId,
      type: 'COLLAB_REQUEST',
      title: 'Looking for a Finance or Business Creator for a Dual-Channel "AI Tools Saving Nigerians Money" Episode',
      niche: 'Technology',
      loc: 'Ibadan / Lagos or Remote Split-Screen',
      desc: 'We record Part 1 on my channel and Part 2 on yours to cross-pollinate both audiences naturally!',
      spots: 2,
    },
    {
      uid: userIdByEmail['amaka@genv.africa'],
      type: 'CREW_SWAP',
      title: 'Enugu / South-East Creators Camera & Sound Crew Swap Saturdays',
      niche: 'Nollywood & film',
      loc: 'Enugu',
      desc: 'Tired of shooting solo on a tripod? Let us team up in groups of 3 every Saturday — 2 hours per creatorchannel!',
      spots: 3,
    },
  ];
  for (const col of collabsData) {
    await query(
      `INSERT INTO collaborations (creator_user_id, collab_type, title, niche_id, location, description, spots_available)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [col.uid, col.type, col.title, nicheIdByName[col.niche], col.loc, col.desc, col.spots]
    );
  }

  // Creative Competitions & Challenges (MVP.pdf Page 2)
  const challengesData = [
    {
      title: 'The Tight 4-Minute Story Challenge',
      type: 'STORYTELLING',
      desc: 'Inspired by the GEN V manifesto: publish a tight, zero-fluff 4-minute episode with >50% average view duration.',
      reward: 'Featured Spotlight on GEN V Discovery + 1-on-1 Channel Audit with Founders + +15 Consistency Bonus Points',
      entries: 34,
    },
    {
      title: 'Before & After Thumbnail Makeover Showdown',
      type: 'THUMBNAIL_SHOWDOWN',
      desc: 'Redesign the thumbnail on an older underperforming video and share the 7-day CTR lift with the tribe.',
      reward: 'Custom Thumbnail System Pack + Top Builder Badge',
      entries: 51,
    },
  ];
  for (const ch of challengesData) {
    await query(
      `INSERT INTO challenges (title, challenge_type, description, reward_description, starts_at, ends_at, entries_count, status)
       VALUES ($1, $2, $3, $4, NOW() - INTERVAL '5 days', NOW() + INTERVAL '9 days', $5, 'ACTIVE')`,
      [ch.title, ch.type, ch.desc, ch.reward, ch.entries]
    );
  }

  // Community Discussions
  const threadsData = [
    {
      uid: koredeId,
      cat: 'Growth Wins',
      title: 'Welcome to GEN V Cohort 1: Why 3 Real Subscribers a Day Changes Everything',
      body: 'Most creators burn out chasing a random viral lottery ticket. When 1,000 committed creators show up daily — publishing minimum 4 strong videos a month and genuinely discovering 3 peers every day — nobody builds in isolation anymore. Drop your channel niche, current subscriber count, and 360-day goal below!',
      pinned: true,
      likes: 89,
    },
    {
      uid: userIdByEmail['femi@genv.africa'],
      cat: 'Gear & Production',
      title: 'How I Cut My Generator Fuel Cost from ₦40k/Month to Zero for Editing & Lighting',
      body: 'Sharing my exact breakdown using a 512Wh LiFePO4 portable power station + two 25W bi-color USB-C LED panels. Happy to answer sizing questions for laptops and ring lights!',
      pinned: false,
      likes: 47,
    },
    {
      uid: tundeId,
      cat: 'Feedback & Critique',
      title: '3 Subscribers Away from Unlocking RISER (250 Subs)! What Changed My Retention This Month',
      body: 'Cutting my 25-second intro logo animation and jumping straight into the screen demo raised my 30-second retention from 48% to 71%. Shoutout to Pod 01 for the honest critique!',
      pinned: false,
      likes: 34,
    },
  ];

  for (const th of threadsData) {
    const tRes = await query<{ id: string }>(
      `INSERT INTO community_threads (author_user_id, category, title, body, is_pinned, likes_count, replies_count)
       VALUES ($1, $2, $3, $4, $5, $6, 2)
       RETURNING id`,
      [th.uid, th.cat, th.title, th.body, th.pinned, th.likes]
    );
    await query(
      `INSERT INTO community_replies (thread_id, author_user_id, body)
       VALUES
         ($1, $2, 'This community structure is a game changer. Having a daily checklist + Pod 01 accountability keeps me consistent even after work!'),
         ($1, $3, '100% agreed — genuine comments from fellow creators also help us spot blind spots in our packaging fast.')`,
      [tRes.rows[0].id, chidinmaId, userIdByEmail['amaka@genv.africa']]
    );
  }

  // Reports & Appeals
  await query(
    `INSERT INTO reports (reporter_user_id, target_user_id, category, description, status, sla_due_at)
     VALUES
       ($1, $2, 'FAKE_ACTIVITY', 'Peer unsubscribed within 48 hours of central verification; flagged for moderator review.', 'OPEN', NOW() + INTERVAL '54 hours'),
       ($3, $4, 'POD_AUDIT_FLAG', 'Quarterly Pod Channel Policy Audit note: one video used unlicensed audio; creator notified to update track.', 'UNDER_REVIEW', NOW() + INTERVAL '36 hours')`,
    [userIdByEmail['zainab@genv.africa'], damiId, chidinmaId, userIdByEmail['yinka@genv.africa']]
  );

  await query(
    `INSERT INTO appeals (user_id, status_at_appeal, appeal_reason, supporting_evidence, status)
     VALUES ($1, 'PAUSED', 'My phone screen broke during university practicals for 2 days; I am back online now and completing my 3 outbound tasks today.', 'Repaired device receipt + active in Pod 01 WhatsApp.', 'OPEN')`,
    [damiId]
  );

  // Town Hall summary (MVP.pdf §16 town_halls)
  await query(
    `INSERT INTO town_halls (title, scheduled_at, summary, defaulter_count, defaulters_snapshot, published_by)
     VALUES (
       'Month 1 Cohort Accountability Town Hall & Defaulter Review',
       NOW() - INTERVAL '5 days',
       '94.2% cohort daily completion rate across active Pods! Celebrated 6 new Riser & Builder rank promotions and reviewed 48h pause recovery protocol.',
       1,
       $1::jsonb,
       $2
     )`,
    [
      JSON.stringify([{ displayName: 'Dami Street Kitchen', pod: 'Pod 01 — Lagos Vanguard', status: 'PAUSED', reason: '48h missed outbound window' }]),
      koredeId,
    ]
  );

  // Notifications for Demo Creator, Pod Leader, Moderator & Admin
  await query(
    `INSERT INTO notifications (user_id, notif_type, title, body, action_tab, is_read)
     VALUES
       ($1, 'DAILY_ASSIGNMENTS', 'Today''s 3 Channel Discovery Check-Ins Are Ready (1/3 Completed)', 'Complete your remaining 2 channel discovery check-ins before 11:59 PM (Africa/Lagos).', 'actions', FALSE),
       ($1, 'MILESTONE_REACHED', '3 Subscribers Away from Riser Rank (250)', 'You are at 247 of 1,000 subscribers. Stay consistent this week.', 'growth', FALSE),
       ($2, 'POD_ALERT', 'Paused Member in Pod 01: Dami Street Kitchen', 'Dami Street Kitchen was paused automatically after 48 hours of missed actions. Reach out via WhatsApp from your Pod view.', 'pod-leader', FALSE),
       ($3, 'ADMIN_MESSAGE', 'Open Reports & Appeals Queue', 'Review open member reports and status appeals within the 72-hour response window.', 'admin', FALSE),
       ($4, 'ADMIN_MESSAGE', 'Autonomous Engine Active: 94.2% Completion Rate', 'Daily assignment distribution and status rules are running automatically across active pods.', 'admin', FALSE)`,
    [tundeId, chidinmaId, ibrahimId, koredeId]
  );

  // Seed initial automatic system activity logs
  await query(
    `INSERT INTO activity_logs (user_id, event_type, metadata, created_at)
     VALUES
       (NULL, 'AUTOMATION_DAILY_CYCLE', '{"status":"completed","membersProcessed":24,"assignmentsDistributed":72}'::jsonb, NOW() - INTERVAL '3 hours'),
       (NULL, 'AUTOMATION_STATUS_CHECK', '{"status":"completed","warnings":1,"paused":1,"suspended":0}'::jsonb, NOW() - INTERVAL '2 hours'),
       ($1, 'ASSIGNMENT_VERIFIED', '{"method":"YOUTUBE_OAUTH_API","slot":1}'::jsonb, NOW() - INTERVAL '90 minutes'),
       ($2, 'QUARTERLY_POD_AUDIT_COMPLETED', '{"podNumber":1,"nextDueInDays":76}'::jsonb, NOW() - INTERVAL '14 days')`,
    [tundeId, chidinmaId]
  );

  await ensureUpgradesAndFounderAccounts();
  await recalculateLeaderboards();
  console.log('[GEN V] Seed complete.');
}

/**
 * Idempotent non-destructive upgrade routine executed on every boot (both fresh and existing DBs)
 * to enforce role naming ("Founders" / "Admin"), 5 Admins x 6 Pods supervision, <= 20 Pod capacity,
 * 4-plan subscriptions, multi-account discount config, referral phone hashes, video count sync,
 * and isolated Founder accounts without wiping existing user or payment records.
 */
export async function ensureUpgradesAndFounderAccounts(): Promise<void> {
  // 1. Ensure system roles use exact required names ("Founders", "Admin", "Pod Leader", "Creator")
  const coreRoles = [
    { slug: 'creator', name: 'Creator', tier: 'creator', desc: 'Active GEN V YouTube creator.' },
    {
      slug: 'pod_leader',
      name: 'Pod Leader',
      tier: 'pod_leader',
      desc: 'Coordinates a 20-creator Pod, reviews tagged reports, and conducts quarterly audits.',
    },
    {
      slug: 'admin_moderator',
      name: 'Admin',
      tier: 'admin_moderator',
      desc: 'Supervises assigned Pods, manages reports, tags Pod Leaders, and drafts broadcasts for Founder approval.',
    },
    {
      slug: 'community_admin',
      name: 'Admin',
      tier: 'community_admin',
      desc: 'Supervises assigned Pods, manages reports, tags Pod Leaders, and drafts broadcasts for Founder approval.',
    },
    {
      slug: 'founder',
      name: 'Founders',
      tier: 'founder',
      desc: 'Executive Founders authority across the entire GEN V platform.',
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

  // 2. Ensure core system_settings for 40-member Pod cap (30 Pods = 30 Pod Leaders), 4 Subscription Plans, Multi-Account Discounts, Referrals & Quarterly Rotation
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
     ON CONFLICT (key) DO UPDATE SET
       value_json = CASE WHEN (system_settings.value_json->>'value')::int = 500 THEN '{"value":1000}'::jsonb ELSE system_settings.value_json END,
       description = 'Monthly GEN V membership subscription in Naira (₦1,000)'`
  );

  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('subscription_plans_config', $1::jsonb, 'Four GEN V subscription plans (Monthly, Quarterly, Six Months, Annual)')
     ON CONFLICT (key) DO NOTHING`,
    [JSON.stringify({ plans: DEFAULT_SUBSCRIPTION_PLANS })]
  );

  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('multi_account_discount_config', $1::jsonb, 'Founder-configurable multi-account discount tiers (default 0% until approved by Founders)')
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

  const nextRotIso = new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString();
  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('pod_rotation_config', $1::jsonb, 'Automatic Quarterly Pod Rotation configuration (90 days, 40 members/Pod)')
     ON CONFLICT (key) DO UPDATE SET
       value_json = jsonb_set(system_settings.value_json, '{maxPodCapacity}', '40'::jsonb, true),
       description = 'Automatic Quarterly Pod Rotation configuration (90 days, 40 members/Pod)'`,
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
    `UPDATE subscription_payments SET amount_ngn = 1000 WHERE provider = 'DEMO_GRANT' AND amount_ngn = 500`
  );
  await query(
    `UPDATE subscription_payments SET status = 'SUCCESSFUL', verified_at = COALESCE(verified_at, created_at) WHERE status = 'PAID'`
  );
  await query(
    `UPDATE creator_profiles
     SET subscription_expires_at = COALESCE(subscription_expires_at, NOW() + INTERVAL '30 days')
     WHERE membership_status = 'ACTIVE' AND subscription_expires_at IS NULL`
  );

  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('audit_interval_days', '{"value":90}'::jsonb, 'Quarterly Pod Channel Policy Audit recurrence in days (90 days)')
     ON CONFLICT (key) DO NOTHING`
  );

  const todayIso = new Date().toISOString().slice(0, 10);
  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES (
       'automation_controller',
       $1::jsonb,
       'Autonomous Assignment & Accountability Engine supervisor state'
     ) ON CONFLICT (key) DO NOTHING`,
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

  // 3. Enforce Pod capacity = 40 (30 Pods x 40 members) and quarterly policy audit timestamps
  await query(`UPDATE pods SET capacity = 40`);
  await query(
    `UPDATE pods
     SET next_policy_audit_due_at = COALESCE(last_policy_audit_at, NOW()) + INTERVAL '90 days'
     WHERE next_policy_audit_due_at IS NULL`
  );

  // 4. Remove "First Scheduled Upload" / legacy scheduled upload achievement badges (Part 7.2)
  await query(
    `DELETE FROM achievements
     WHERE badge_slug IN ('first_scheduled_upload', 'first_upload_on_time')
        OR badge_name ILIKE '%Scheduled Upload%'`
  );

  // 5. Clear legacy PENDING_REVIEW verification records & mark seeded YouTube channels google_oauth_verified
  await query(
    `UPDATE verification_records
     SET status = 'APPROVED', method = 'CENTRAL_SYSTEM_VERIFIED', reviewed_at = COALESCE(reviewed_at, NOW())
     WHERE status = 'PENDING_REVIEW'`
  );
  await query(
    `UPDATE assignments SET status = 'VERIFIED', completed_at = COALESCE(completed_at, NOW())
     WHERE status = 'SUBMITTED_PROOF'`
  );
  await query(
    `UPDATE youtube_channels
     SET google_oauth_verified = TRUE, verification_mode = 'OAUTH_API'
     WHERE verification_status = 'VERIFIED' AND google_oauth_verified = FALSE`
  );
  await query(
    `UPDATE users
     SET google_id = 'google-seeded-' || id::text
     WHERE google_id IS NULL AND id IN (SELECT user_id FROM profiles WHERE onboarding_completed = TRUE)`
  );

  // 6. Provision isolated 2 Founder accounts (Paul Olaniyi & Korede Fagbola — preserved untouched)
  const founderPassHash = await bcrypt.hash('Founder2026!', 10);
  const founderRoleRes = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = 'founder'`);
  const adminRoleRes = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = 'community_admin'`);
  const modRoleRes = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = 'admin_moderator'`);
  const creatorRoleRes = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = 'creator'`);

  const foundersList = [
    {
      email: 'paul.founder@genv.africa',
      fullName: 'Paul Olaniyi',
      displayName: 'Paul Olaniyi (Co-Founder)',
      city: 'Ibadan',
    },
    {
      email: 'korede.founder@genv.africa',
      fullName: 'Korede Fagbola',
      displayName: 'Korede Fagbola (Founder)',
      city: 'Lagos',
    },
  ];

  for (const f of foundersList) {
    const existing = await query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [f.email]);
    let fUid: string;
    if (existing.rows.length > 0) {
      fUid = existing.rows[0].id;
    } else {
      const ins = await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, email_verified, is_demo, last_login_at)
         VALUES ($1, $2, TRUE, FALSE, NOW())
         RETURNING id`,
        [f.email, founderPassHash]
      );
      fUid = ins.rows[0].id;

      await query(
        `INSERT INTO profiles (
           user_id, full_name, display_name, country, city, timezone, bio,
           adult_confirmed, ndpa_consent, ndpa_consent_at, terms_accepted, terms_accepted_at,
           onboarding_step, onboarding_completed
         ) VALUES ($1, $2, $3, 'Nigeria', $4, 'Africa/Lagos', 'Executive Founder at GEN V.', TRUE, TRUE, NOW(), TRUE, NOW(), 5, TRUE)
         ON CONFLICT (user_id) DO NOTHING`,
        [fUid, f.fullName, f.displayName, f.city]
      );

      await query(
        `INSERT INTO creator_profiles (user_id, member_status, membership_status, current_rank, reciprocity_balance)
         VALUES ($1, 'ACTIVE', 'WAIVED', 'Icon', 0)
         ON CONFLICT (user_id) DO NOTHING`,
        [fUid]
      );
    }

    // Keep Founders distinct from the 5 Admin accounts
    if (adminRoleRes.rows[0]?.id) {
      await query(`DELETE FROM user_roles WHERE user_id = $1 AND role_id = $2`, [
        fUid,
        adminRoleRes.rows[0].id,
      ]);
    }
    if (modRoleRes.rows[0]?.id) {
      await query(`DELETE FROM user_roles WHERE user_id = $1 AND role_id = $2`, [
        fUid,
        modRoleRes.rows[0].id,
      ]);
    }
    for (const rId of [creatorRoleRes.rows[0]?.id, founderRoleRes.rows[0]?.id]) {
      if (rId) {
        await query(
          `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [fUid, rId]
        );
      }
    }
  }

  // 7. Ensure 5 Admin accounts exist, and assign each Admin to oversee 6 Pods (Pods 1-6, 7-12, 13-18, 19-24, 25-30)
  const adminCandidates = [
    'moderator@genv.africa',
    'admin@genv.africa',
    'amaka@genv.africa',
    'femi@genv.africa',
    'zainab@genv.africa',
  ];
  const resolvedAdminIds: string[] = [];
  for (const email of adminCandidates) {
    const uRes = await query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [email]);
    if (uRes.rows[0]?.id && adminRoleRes.rows[0]?.id) {
      const uid = uRes.rows[0].id;
      await query(
        `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [uid, adminRoleRes.rows[0].id]
      );
      resolvedAdminIds.push(uid);
    }
  }

  if (resolvedAdminIds.length > 0) {
    for (let i = 0; i < resolvedAdminIds.length; i++) {
      const adminId = resolvedAdminIds[i];
      const startPod = i * 6 + 1;
      const endPod = startPod + 5;
      await query(
        `UPDATE pods SET supervising_admin_id = $1 WHERE pod_number BETWEEN $2 AND $3`,
        [adminId, startPod, endPod]
      );
    }
  }

  // 8. Backfill phone_hash on all profiles for exact Referrer's Phone Number validation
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

  // 9. Rebalance Pods to <= 20 capacity & ensure 0 onboarded creators are Unassigned
  await rebalanceAllPodsAndAssignUnassigned();

  // 10. Sync creator_goals.baseline_videos_count + seed sample Video Log entries for creator@genv.africa if empty
  const tundeRes = await query<{ id: string }>(`SELECT id FROM users WHERE email = 'creator@genv.africa'`);
  if (tundeRes.rows[0]?.id) {
    const tid = tundeRes.rows[0].id;
    const vCnt = await query<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM video_logs WHERE user_id = $1`, [tid]);
    if ((vCnt.rows[0]?.cnt ?? 0) === 0) {
      const chRes = await query<{ videos_count: number }>(
        `SELECT videos_count FROM youtube_channels WHERE user_id = $1`,
        [tid]
      );
      const totalV = Math.max(2, Number(chRes.rows[0]?.videos_count ?? 29));
      await query(
        `UPDATE creator_goals SET baseline_videos_count = $2 WHERE user_id = $1`,
        [tid, totalV - 2]
      );
      await query(
        `INSERT INTO video_logs (user_id, video_title, video_url, published_at, notes)
         VALUES
           ($1, 'Building Local AI Agents on a Budget Laptop in Nigeria', 'https://www.youtube.com/watch?v=genv-ai-01', CURRENT_DATE - INTERVAL '6 days', 'Strong 68% 30-second retention hook'),
           ($1, 'My Complete ₦85k Desk Lighting & Audio Setup Breakdown', 'https://www.youtube.com/watch?v=genv-studio-02', CURRENT_DATE - INTERVAL '2 days', 'Studio breakdown episode')`,
        [tid]
      );
      await syncCreatorVideoCount(tid);
    }
  }

  // Align baseline_videos_count for all other existing creators so Video Log additions/deletions stay exact
  await query(
    `UPDATE creator_goals cg
     SET baseline_videos_count = GREATEST(
       0,
       COALESCE((SELECT yc.videos_count FROM youtube_channels yc WHERE yc.user_id = cg.user_id), cg.baseline_videos_count)
       - (SELECT COUNT(*)::int FROM video_logs vl WHERE vl.user_id = cg.user_id)
     )`
  );
}
