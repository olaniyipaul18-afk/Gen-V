import React, { useState } from 'react';
import {
  ArrowRight,
  Users,
  TrendingUp,
  Clock,
  Globe,
  Camera,
  Trophy,
  Award,
  GraduationCap,
  Calendar,
  CheckCircle2,
  Sparkles,
  Sun,
  Moon,
  Lock,
  Mail,
  UserPlus,
  Handshake,
  MessageSquare,
  AtSign,
  LogIn,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { HeroLiveReactions } from '../components/HeroLiveReactions';
import { apiFetch, setStoredToken } from '../lib/api';

interface LandingProps {
  overview: any;
  onAuthenticated: (user: any) => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export function LandingPage({ overview, onAuthenticated, theme, onToggleTheme }: LandingProps) {
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'reset'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [sandboxResetHint, setSandboxResetHint] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Interactive growth calculator state
  // Toggle 1: Subscribers (0-1000) -> Days (3 subs/day) & Monetization % (1000 = 100%)
  // Toggle 2: Viewers (0-104, step 2) -> Weeks (2 viewers/week)
  const [calcSubs, setCalcSubs] = useState(150);
  const [calcViewers, setCalcViewers] = useState(14);

  const monthlyFee = Number(overview?.monthlyFeeNgn || 1000);
  const calcDays = Math.ceil(calcSubs / 3);
  const calcWeeks = Math.round(calcViewers / 2);
  const monetizationPct = Number(((calcSubs / 1000) * 100).toFixed(1));

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      if (authMode === 'register') {
        const cleanFull = fullName.trim();
        const cleanDisplay = (displayName.trim() || cleanFull.split(/\s+/)[0] || '').trim();
        if (!cleanFull || cleanFull.length < 2) {
          setAuthError('Please enter your full name.');
          setAuthLoading(false);
          return;
        }
        if (!cleanDisplay || cleanDisplay.length < 2) {
          setAuthError('Please enter your creator display name.');
          setAuthLoading(false);
          return;
        }
        const res = await apiFetch('/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            password,
            fullName: cleanFull,
            displayName: cleanDisplay,
          }),
        });
        setStoredToken(res.token);
        onAuthenticated(res.user);
      } else if (authMode === 'login') {
        const res = await apiFetch('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim(), password }),
        });
        setStoredToken(res.token);
        onAuthenticated(res.user);
      } else {
        if (!resetCode) {
          const res = await apiFetch('/auth/forgot-password', {
            method: 'POST',
            body: JSON.stringify({ email: email.trim() }),
          });
          setAuthNotice(res.message);
          if (res.sandboxResetCode) {
            setSandboxResetHint(res.sandboxResetCode);
            setResetCode(res.sandboxResetCode);
          }
        } else {
          const res = await apiFetch('/auth/reset-password', {
            method: 'POST',
            body: JSON.stringify({ token: resetCode, newPassword: password }),
          });
          setAuthNotice(res.message);
          setAuthMode('login');
          setResetCode('');
          setSandboxResetHint(null);
        }
      }
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleGoogleAuth() {
    setAuthError(null);
    try {
      const res = await apiFetch('/auth/google/init', { method: 'POST' });
      if (res.configured && res.authUrl) {
        window.location.href = res.authUrl;
      } else {
        setAuthNotice(res.message);
      }
    } catch (err: any) {
      setAuthError(err.message);
    }
  }

  return (
    <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#090A0F]/85 backdrop-blur-xl studio-surface">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <BrandLogo size="md" showTagline />

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-300">
            <a href="#reality" className="hover:text-rose-400 transition">The Reality</a>
            <a href="#system" className="hover:text-rose-400 transition">Growth OS</a>
            <a href="#beyond" className="hover:text-rose-400 transition">Academy & Events</a>
            <a href="#blueprint" className="hover:text-rose-400 transition">30-Pod Structure</a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              onClick={onToggleTheme}
              title="Switch Studio Theme"
              className="p-2 rounded-lg border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white transition"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={() => {
                setAuthMode('login');
                setAuthError(null);
                setAuthModalOpen(true);
              }}
              className="px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-200 hover:bg-slate-800/60 transition whitespace-nowrap"
            >
              Sign in
            </button>
            <button
              onClick={() => {
                setAuthMode('register');
                setAuthError(null);
                setAuthModalOpen(true);
              }}
              className="px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-bold bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white shadow-lg shadow-rose-600/25 hover:brightness-110 transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>Create an account</span>
              <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 hidden xs:inline" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section (Exact 5-creator studio image on pure pitch-black studio stage) */}
      <section className="relative overflow-hidden bg-black pt-9 sm:pt-14 pb-0 border-b border-slate-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 relative">
          <div className="max-w-4xl mx-auto text-center relative z-20">
            <h1 className="text-3xl sm:text-5xl md:text-6xl font-black tracking-tight leading-[1.09] mb-3.5 sm:mb-4">
              <span className="block text-white keep-white">3 New YouTube Subscribers Every Day.</span>
              <span className="block mt-1.5 sm:mt-2 bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 bg-clip-text text-transparent">
                1,000 in 360 Days.
              </span>
            </h1>

            <p className="text-base sm:text-xl text-white/80 keep-white font-medium mb-5 sm:mb-6">
              And we’re just getting started…
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
              <button
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                  setAuthModalOpen(true);
                }}
                className="px-7 py-3 sm:py-3.5 rounded-full font-bold text-sm sm:text-base bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white shadow-xl shadow-rose-600/30 hover:scale-[1.02] transition inline-flex items-center gap-2"
              >
                Create an account <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
              <button
                onClick={() => {
                  setAuthMode('login');
                  setAuthError(null);
                  setAuthModalOpen(true);
                }}
                className="px-7 py-3 sm:py-3.5 rounded-full font-bold text-sm sm:text-base border border-slate-700 bg-[#0F111A] hover:border-rose-500/60 text-white keep-white transition inline-flex items-center gap-2"
              >
                <LogIn className="w-4 h-4 text-emerald-400" />
                Sign in
              </button>
            </div>
          </div>

          {/* Exact Untouched 5-Creator Studio Image + Live-Stream Floating Reaction Icons Emerging From Behind Each Creator */}
          <div className="max-w-[76rem] mx-auto -mt-6 sm:-mt-12 md:-mt-16 lg:-mt-20 xl:-mt-24 relative z-10 pointer-events-none">
            <div className="relative w-[126%] max-w-none -ml-[13%] sm:w-[108%] sm:-ml-[4%] md:w-full md:mx-auto">
              <img
                src="/images/hero-creators-exact.webp"
                alt="Five diverse African YouTube creators across sports, healthcare, lifestyle, culinary, and business niches"
                className="w-full h-auto block select-none"
              />
              <HeroLiveReactions />
            </div>
          </div>
        </div>
      </section>

      {/* Dear Content Creator — Interactive Growth Trajectory Section */}
      <section id="reality" className="py-12 lg:py-16 border-t border-slate-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-5 lg:gap-6 items-stretch">
          {/* Portrait Card: Left on Desktop (lg:order-1), Below Toggles Panel on Mobile (order-2) */}
          <div className="order-2 lg:order-1 lg:col-span-4 xl:col-span-3 relative rounded-2xl overflow-hidden border border-slate-800 bg-[#11131C] shadow-xl min-h-[430px] sm:min-h-[490px] lg:min-h-full flex flex-col justify-end studio-surface">
            <img
              src="/images/nigerian-creator-ringlight.jpg?v=2"
              alt="Nigerian female YouTube content creator sitting behind a ring light recording"
              className="absolute inset-0 w-full h-full object-cover object-[50%_38%]"
              loading="lazy"
            />
            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/85 via-black/35 to-transparent pointer-events-none"
            />
            <div className="relative z-10 p-4 sm:p-5">
              <button
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                  setAuthModalOpen(true);
                }}
                className="w-full py-3 rounded-xl font-bold text-sm bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white shadow-lg shadow-rose-600/25 hover:brightness-110 transition flex items-center justify-center gap-2"
              >
                Create an account <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Interactive Growth Studio Card: Compact Horizontal Layout on Mobile (order-1), Locked Right Panel on Desktop (lg:order-2) */}
          <div className="order-1 lg:order-2 lg:col-span-8 xl:col-span-9 rounded-2xl border border-slate-800 bg-[#11131C] p-4 sm:p-6 lg:p-8 shadow-xl flex flex-col justify-between gap-3.5 sm:gap-5 lg:gap-6 studio-surface">
            <div>
              <div className="text-sm sm:text-xl lg:text-2xl font-extrabold tracking-tight bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 bg-clip-text text-transparent inline-block">
                Dear Content Creator,
              </div>
              <h2 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight text-slate-100 mt-0.5 lg:mt-1">
                This is how you grow...
              </h2>
            </div>

            <div className="space-y-3 sm:space-y-4 lg:space-y-5">
              {/* Toggle 1: Subscriber (0 - 1000) */}
              <div>
                <div className="flex justify-between items-center gap-2 lg:gap-3 text-[11px] sm:text-xs lg:text-sm font-semibold mb-1 lg:mb-2">
                  <span className="text-slate-400">Drag to see what the next 365 Days look like</span>
                  <span className="text-slate-100 font-bold whitespace-nowrap">
                    {calcSubs.toLocaleString()} Subs
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1000}
                  step={1}
                  value={calcSubs}
                  onChange={(e) => setCalcSubs(Number(e.target.value))}
                  className="w-full accent-rose-500 cursor-pointer"
                />
              </div>

              {/* Toggle 2: Viewers (0 - 104, step 2) */}
              <div>
                <div className="flex justify-between items-center gap-2 lg:gap-3 text-[11px] sm:text-xs lg:text-sm font-semibold mb-1 lg:mb-2">
                  <span className="text-slate-400">Drag to see what the next 365 Days look like</span>
                  <span className="text-slate-100 font-bold whitespace-nowrap">
                    {calcViewers} Viewers
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={104}
                  step={2}
                  value={calcViewers}
                  onChange={(e) => setCalcViewers(Number(e.target.value))}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
              </div>
            </div>

            {/* Three Metric Boxes: Kept Side-by-Side (grid-cols-3) on Mobile & Desktop */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3.5 lg:gap-4">
              <div className="px-2 py-2.5 sm:p-4 lg:p-5 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col items-center justify-center text-center studio-surface-muted">
                <Calendar className="w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6 text-rose-400 mb-1 lg:mb-2" />
                <div className="text-lg sm:text-2xl lg:text-3xl font-black text-rose-400 leading-tight">
                  {calcDays}
                </div>
                <div className="text-[11px] sm:text-xs lg:text-sm font-bold text-slate-100 mt-0.5 lg:mt-1">
                  Days
                </div>
                <div className="text-[9px] sm:text-[10px] lg:text-[11px] text-slate-400 mt-0.5 leading-tight">
                  3 subscribers / day
                </div>
              </div>

              <div className="px-2 py-2.5 sm:p-4 lg:p-5 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col items-center justify-center text-center studio-surface-muted">
                <Calendar className="w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6 text-amber-400 mb-1 lg:mb-2" />
                <div className="text-lg sm:text-2xl lg:text-3xl font-black text-amber-400 leading-tight">
                  {calcWeeks}
                </div>
                <div className="text-[11px] sm:text-xs lg:text-sm font-bold text-slate-100 mt-0.5 lg:mt-1">
                  Weeks
                </div>
                <div className="text-[9px] sm:text-[10px] lg:text-[11px] text-slate-400 mt-0.5 leading-tight">
                  2 viewers / week
                </div>
              </div>

              <div className="px-2 py-2.5 sm:p-4 lg:p-5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col items-center justify-center text-center">
                <svg
                  viewBox="0 0 28 20"
                  aria-hidden="true"
                  className="w-5 h-3.5 sm:w-6 sm:h-4 lg:w-7 lg:h-5 mb-1 lg:mb-2 shrink-0"
                >
                  <rect width="28" height="20" rx="5" fill="#EF4444" />
                  <path d="M11.2 5.7L18.8 10L11.2 14.3V5.7Z" fill="#FFFFFF" />
                </svg>
                <div className="text-lg sm:text-2xl lg:text-3xl font-black text-emerald-400 leading-tight">
                  {monetizationPct}%
                </div>
                <div className="text-[10px] sm:text-xs lg:text-sm font-bold text-emerald-300 mt-0.5 lg:mt-1 leading-tight lg:leading-snug">
                  Monetization Subscriber Count
                </div>
                <div className="text-[9px] sm:text-[10px] lg:text-[11px] text-emerald-300/80 mt-0.5 leading-tight">
                  {calcSubs >= 1000
                    ? '1,000 / 1,000 · Monetized!'
                    : `${(1000 - calcSubs).toLocaleString()} subs away from 1,000`}
                </div>
              </div>
            </div>

            {/* Bottom GEN V Description Box */}
            <div className="p-3 sm:p-4 lg:p-5 rounded-xl bg-slate-950/80 border border-slate-800 text-slate-300 text-xs sm:text-sm lg:text-base leading-snug lg:leading-relaxed studio-surface-muted">
              Gen V gives creators the systems and tools to stay consistent, grow against all odds, and land 3 new YouTube subscribers every day for 360 days.
            </div>
          </div>
        </div>
      </section>

      {/* Benefits Section: With ₦1,000, you can get... */}
      <section id="system" className="py-14 lg:py-16 border-t border-slate-900 bg-[#0C0E16] studio-bg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-4xl mx-auto mb-10 lg:mb-12">
            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight text-slate-100 pb-1">
              With ₦
              <span className="bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 bg-clip-text text-transparent">
                1,000
              </span>{' '}
              per month, you get...
            </h2>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
            {[
              {
                icon: Clock,
                color: 'text-rose-400',
                title: 'Engagement',
                desc: '25Mins+ Watchtime on your Videos Weekly',
              },
              {
                icon: TrendingUp,
                color: 'text-emerald-400',
                title: 'Growth',
                desc: '3 Subs Daily/1k Subs in a Year',
              },
              {
                icon: Users,
                color: 'text-cyan-400',
                title: 'Inner Circle',
                desc: 'Connect with 40 Creators in a Pod',
              },
              {
                icon: Globe,
                color: 'text-amber-400',
                title: 'Community',
                desc: 'Connect with 1000+ Creators in a tribe',
              },
              {
                icon: Camera,
                color: 'text-violet-400',
                title: 'Production',
                desc: 'Access to production tools and gadgets',
              },
              {
                icon: GraduationCap,
                color: 'text-sky-400',
                title: 'Training',
                desc: 'Access to exclusive trainings for creators',
              },
              {
                icon: Trophy,
                color: 'text-orange-400',
                title: 'Contests',
                desc: 'Competitions, Games and Activities for Creators',
              },
              {
                icon: Handshake,
                color: 'text-pink-400',
                title: 'Networking',
                desc: 'Hangouts/Meet ups for Creators',
              },
            ].map((item, idx) => (
              <div
                key={idx}
                className="p-4 sm:p-6 rounded-2xl border border-slate-800 bg-[#11131C] hover:border-slate-700 transition studio-surface"
              >
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-center mb-3 sm:mb-4 studio-surface-muted">
                  <item.icon className={`w-5 h-5 sm:w-6 sm:h-6 ${item.color}`} />
                </div>
                <h3 className="font-extrabold text-sm sm:text-lg text-slate-100 mb-1 sm:mb-1.5">
                  {item.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-400 leading-snug sm:leading-relaxed">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 3: Beyond Subscriber Growth + Pod Collaboration Showcase */}
      <section id="beyond" className="py-16 border-t border-slate-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid lg:grid-cols-12 gap-8 items-center mb-12">
            <div className="lg:col-span-6 space-y-3">
              <div className="text-xs font-bold uppercase tracking-widest text-violet-400">
                Beyond Subscriber Growth
              </div>
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
                A Complete Creator-Development & Networking Ecosystem
              </h2>
              <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
                Subscribers open the door; craft, relationships, and skill keep viewers watching. Connect with fellow African creators for collaborations, workshops, and peer support across 46+ niches.
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <button
                  onClick={() => {
                    setAuthMode('register');
                    setAuthError(null);
                    setAuthModalOpen(true);
                  }}
                  className="px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white shadow-lg shadow-rose-600/20 hover:brightness-110 transition inline-flex items-center gap-1.5"
                >
                  Create an account <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError(null);
                    setAuthModalOpen(true);
                  }}
                  className="px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm border border-slate-700 hover:border-slate-600 text-slate-200 transition"
                >
                  Sign in
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-2xl sm:rounded-3xl overflow-hidden border border-slate-800 bg-[#11131C] shadow-xl">
                <img
                  src="/images/community-pod-collab.jpg"
                  alt="Four African YouTube creators collaborating around cameras, audio gear, and laptops"
                  className="w-full h-60 sm:h-72 lg:h-80 object-cover object-center"
                  loading="lazy"
                />
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                icon: GraduationCap,
                badge: 'Training & Capacity',
                title: 'Creator Academy & Curriculum',
                desc: 'Practical modules on 30-second retention hooks, budget lighting & audio, CTR thumbnail psychology, and monetization beyond AdSense.',
              },
              {
                icon: Calendar,
                badge: 'Live & Physical Gatherings',
                title: 'Conferences, Workshops & Masterclasses',
                desc: 'Hybrid physical summits in Lagos & Ibadan, virtual pan-African conferences, and live pre-publish thumbnail/hook critique labs.',
              },
              {
                icon: Handshake,
                badge: 'Peer Ecosystem',
                title: 'Mentorship, Crew Swaps & Collaborations',
                desc: 'Match with Builder, Trailblazer, and Icon creators for script clinics, dual-channel collab episodes, and local weekend filming swaps.',
              },
              {
                icon: Award,
                badge: 'Skill Sharpening',
                title: 'Creative Competitions & Challenges',
                desc: 'High-energy storytelling sprints and thumbnail makeover showdowns with community voting and spotlight rewards.',
              },
              {
                icon: MessageSquare,
                badge: 'Knowledge Sharing',
                title: 'Community Discussions & Town Halls',
                desc: 'Active discussion boards across gear, solar studio power, retention wins, and transparent monthly accountability Town Halls.',
              },
              {
                icon: Sparkles,
                badge: '46 Creator Niches',
                title: 'Cross-Niche Creator Discovery',
                desc: 'Explore verified creators across Tech, Finance, Nollywood, Food, Agriculture, Music, Education, Faith, Sports, and 37+ more niches.',
              },
            ].map((card, i) => (
              <div
                key={i}
                className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-col justify-between studio-surface"
              >
                <div>
                  <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-violet-400 mb-3">
                    <card.icon className="w-4 h-4" /> {card.badge}
                  </div>
                  <h3 className="text-lg font-bold mb-2">{card.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{card.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 4: Organization & Structure Blueprint */}
      <section id="blueprint" className="py-16 border-t border-slate-900 bg-[#0C0E16] studio-bg">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="rounded-3xl border border-slate-800 bg-[#11131C] p-6 sm:p-10 studio-surface">
            <div className="grid md:grid-cols-2 gap-8 items-center">
              <div>
                <div className="text-xs font-bold uppercase tracking-widest text-emerald-400 mb-2">
                  Operational Architecture
                </div>
                <h2 className="text-2xl sm:text-3xl font-black mb-3">
                  Built as a Transparent Social Enterprise
                </h2>
                <p className="text-sm text-slate-400 leading-relaxed mb-6">
                  GEN V (Generation Value) combines an engineered web platform with human Pod Leadership so 1,000+ creators move forward in lockstep for 360 days.
                </p>
                <div className="space-y-2.5 text-sm">
                  <div className="flex items-center gap-2 text-slate-300">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span><strong>Founders:</strong> Korede Fagbola (Founder) & Paul Olaniyi (Co-Founder)</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span><strong>Tribe Scale:</strong> 25 Target Pods (1,000–1,023 Creators) · 30 Enrolled Pods (1,200 w/ buffer)</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span><strong>Pod Unit:</strong> 40 Creators across ~5 diverse niches + Dedicated Pod Leader</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span><strong>Accessible Entry:</strong> ₦{monthlyFee.toLocaleString()} Monthly Social Enterprise Subscription</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 studio-surface-muted">
                  <div className="text-2xl sm:text-3xl font-black text-rose-500">1,000</div>
                  <div className="text-xs font-semibold text-slate-300 mt-1">Subscriber Target</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Within one 360-day cycle</div>
                </div>
                <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 studio-surface-muted">
                  <div className="text-2xl sm:text-3xl font-black text-emerald-400">30 × 40</div>
                  <div className="text-xs font-semibold text-slate-300 mt-1">Pods × Members</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">1,200 enrolled capacity</div>
                </div>
                <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 studio-surface-muted">
                  <div className="text-2xl sm:text-3xl font-black text-amber-400">₦{monthlyFee.toLocaleString()}</div>
                  <div className="text-xs font-semibold text-slate-300 mt-1">Monthly Commitment</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Sustains tools & operations</div>
                </div>
                <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 studio-surface-muted">
                  <div className="text-2xl sm:text-3xl font-black text-violet-400">46+</div>
                  <div className="text-xs font-semibold text-slate-300 mt-1">Creator Niches</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Unlimited admin categories</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-10 border-t border-slate-900 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <BrandLogo size="sm" />
          <div>
            Gen V gives creators the systems and tools to stay consistent, grow against all odds, and land 3 new YouTube subscribers every day for 360 days.
          </div>
          <div>NDPA Compliant · 18+ Creator Community</div>
        </div>
      </footer>

      {/* Auth Modal (Register / Login / Password Reset / Google OAuth) */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#11131C] p-6 shadow-2xl studio-surface">
            <div className="flex items-center justify-between mb-5">
              <BrandLogo size="sm" />
              <button
                onClick={() => setAuthModalOpen(false)}
                className="text-xs font-semibold text-slate-400 hover:text-white px-2 py-1 rounded"
              >
                Close ✕
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 mb-5 text-[11px] sm:text-xs font-bold studio-surface-muted">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className={`py-2 px-1.5 rounded-lg transition leading-tight ${
                  authMode === 'register' ? 'bg-rose-600 text-white keep-white' : 'text-slate-400'
                }`}
              >
                Create an account
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className={`py-2 px-1.5 rounded-lg transition leading-tight ${
                  authMode === 'login' ? 'bg-rose-600 text-white keep-white' : 'text-slate-400'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('reset');
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className={`py-2 px-1.5 rounded-lg transition leading-tight ${
                  authMode === 'reset' ? 'bg-rose-600 text-white keep-white' : 'text-slate-400'
                }`}
              >
                Reset Pass
              </button>
            </div>

            {authError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
                {authError}
              </div>
            )}
            {authNotice && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">
                {authNotice}
                {sandboxResetHint && (
                  <div className="mt-1 font-mono text-[11px]">Reset Code pre-filled: {sandboxResetHint}</div>
                )}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3.5">
              {authMode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Full Name *</label>
                    <div className="relative">
                      <UserPlus className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Tolu Ogunyemi"
                        className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-rose-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Creator Display Name *</label>
                    <div className="relative">
                      <AtSign className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="e.g. ToluCreates"
                        className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-rose-500"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Email Address *</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@creator.com"
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>

              {authMode === 'reset' && sandboxResetHint && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Reset Code</label>
                  <input
                    type="text"
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono"
                  />
                </div>
              )}

              {(authMode !== 'reset' || Boolean(resetCode)) && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {authMode === 'reset' ? 'New Password (min 8 chars) *' : 'Password *'}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-rose-500"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 rounded-xl font-bold text-sm bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white shadow-lg shadow-rose-600/25 hover:brightness-110 transition"
              >
                {authLoading
                  ? 'Please wait…'
                  : authMode === 'register'
                  ? 'Create an account'
                  : authMode === 'login'
                  ? 'Sign in'
                  : resetCode
                  ? 'Confirm New Password'
                  : 'Generate Password Reset Code'}
              </button>
            </form>

            {authMode !== 'reset' && (
              <div className="mt-4 pt-4 border-t border-slate-800 space-y-2.5">
                <button
                  type="button"
                  onClick={handleGoogleAuth}
                  className="w-full py-2.5 rounded-xl border border-slate-700 hover:border-slate-600 text-xs font-semibold flex items-center justify-center gap-2 transition"
                >
                  <span>G</span> Continue with Google (OAuth 2.0)
                </button>
                <div className="text-[11px] text-slate-500 text-center">
                  Demo password for all seeded demo accounts: <code className="text-slate-300">GenV2026!</code>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
