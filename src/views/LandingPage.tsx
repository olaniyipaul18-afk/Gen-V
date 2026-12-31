import React, { useState } from 'react';
import {
  ArrowRight,
  Users,
  TrendingUp,
  Clock,
  Globe,
  Camera,
  Trophy,
  GraduationCap,
  Calendar,
  Sun,
  Moon,
  Lock,
  Mail,
  Handshake,
  LogIn,
  Phone,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { GoogleAuthButton } from '../components/GoogleOAuthAndPassword';
import { HeroLiveReactions } from '../components/HeroLiveReactions';

interface LandingProps {
  overview: any;
  onAuthenticated?: (user: any) => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  initialAuthError?: string;
}

export function LandingPage({
  overview: _overview,
  theme,
  onToggleTheme,
  initialAuthError = '',
}: LandingProps) {
  const [authModalOpen, setAuthModalOpen] = useState(Boolean(initialAuthError));
  const [authMode, setAuthMode] = useState<'login' | 'register'>('register');
  const [referrerPhone, setReferrerPhone] = useState('');
  const [authError, setAuthError] = useState<string | null>(initialAuthError || null);
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotStatus, setForgotStatus] = useState<string | null>(null);
  const [forgotLoading, setForgotLoading] = useState(false);

  async function handleForgotPassword(e: React.FormEvent) {
    e.preventDefault();
    setForgotStatus(null);
    setForgotLoading(true);
    try {
      const res = await fetch('/api/auth/password/forgot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotEmail.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      setForgotStatus(data.message || 'If an account exists, a reset link has been sent.');
    } catch {
      setForgotStatus('Could not process the request. Please try again.');
    } finally {
      setForgotLoading(false);
    }
  }

  // Interactive growth calculator state
  // Toggle 1: Subscribers (0-1000) -> Days (1 new sub/day) & Monetization % (1000 = 100%)
  // Toggle 2: Viewers (0-104, step 2) -> Weeks (2 viewers/week)
  const [calcSubs, setCalcSubs] = useState(150);
  const [calcViewers, setCalcViewers] = useState(14);

  const calcDays = Math.ceil(calcSubs / 1); // interval of 1: 1 new subscriber per day
  const calcWeeks = Math.round(calcViewers / 2);
  const monetizationPct = Number(((calcSubs / 1000) * 100).toFixed(1));

  return (
    <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#090A0F]/85 backdrop-blur-xl studio-surface">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <BrandLogo size="md" showTagline />

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-300">
            <a href="#reality" className="hover:text-rose-400 transition">How You Grow</a>
            <a href="#system" className="hover:text-rose-400 transition">Benefits</a>
            <a href="#beyond" className="hover:text-rose-400 transition">How Gen V Works</a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              onClick={onToggleTheme}
              title="Switch Studio Theme"
              className="p-2 rounded-lg border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white transition"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <a
              href="/contact-us"
              className="px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-200 hover:bg-slate-800/60 transition whitespace-nowrap"
            >
              Contact Us
            </a>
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
              <span className="block text-white keep-white">New YouTube Subscribers Every Day.</span>
              <span className="block mt-1.5 sm:mt-2 bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 bg-clip-text text-transparent">
                1,000 in 365 Days.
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

          {/* 3D Cinematic Animated 5-Creator Studio Image + Live-Stream Floating Reaction Icons Emerging From Behind Each Creator */}
          <div className="max-w-[76rem] mx-auto -mt-6 sm:-mt-12 md:-mt-16 lg:-mt-20 xl:-mt-24 relative z-10 pointer-events-none">
            <div className="relative w-[126%] max-w-none -ml-[13%] sm:w-[108%] sm:-ml-[4%] md:w-full md:mx-auto">
              <img
                src="/images/hero-creators-3d.webp"
                alt="Five diverse African YouTube creators across sports, healthcare, lifestyle, culinary, and business niches in 3D cinematic animation"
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
                <div className="flex justify-between items-center gap-2 lg:gap-3 text-sm sm:text-xs lg:text-sm font-semibold mb-1 lg:mb-2">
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
                <div className="flex justify-between items-center gap-2 lg:gap-3 text-sm sm:text-xs lg:text-sm font-semibold mb-1 lg:mb-2">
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
                <div className="text-sm sm:text-xs lg:text-sm font-bold text-slate-100 mt-0.5 lg:mt-1">
                  Days
                </div>
                <div className="text-[9px] sm:text-sm lg:text-sm text-slate-400 mt-0.5 leading-tight">
                  1 new subscriber / day
                </div>
              </div>

              <div className="px-2 py-2.5 sm:p-4 lg:p-5 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col items-center justify-center text-center studio-surface-muted">
                <Calendar className="w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6 text-amber-400 mb-1 lg:mb-2" />
                <div className="text-lg sm:text-2xl lg:text-3xl font-black text-amber-400 leading-tight">
                  {calcWeeks}
                </div>
                <div className="text-sm sm:text-xs lg:text-sm font-bold text-slate-100 mt-0.5 lg:mt-1">
                  Weeks
                </div>
                <div className="text-[9px] sm:text-sm lg:text-sm text-slate-400 mt-0.5 leading-tight">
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
                <div className="text-sm sm:text-xs lg:text-sm font-bold text-emerald-300 mt-0.5 lg:mt-1 leading-tight lg:leading-snug">
                  Monetization Subscriber Count
                </div>
                <div className="text-[9px] sm:text-sm lg:text-sm text-emerald-300/80 mt-0.5 leading-tight">
                  {calcSubs >= 1000
                    ? '1,000 / 1,000 · Monetized!'
                    : `${(1000 - calcSubs).toLocaleString()} subs away from 1,000`}
                </div>
              </div>
            </div>

            {/* Bottom GEN V Description Box */}
            <div className="p-3 sm:p-4 lg:p-5 rounded-xl bg-slate-950/80 border border-slate-800 text-slate-300 text-xs sm:text-sm lg:text-base leading-snug lg:leading-relaxed studio-surface-muted">
              Gen V gives creators the systems and tools to stay consistent, grow against all odds, and gain new YouTube subscribers every day for 365 days.
            </div>
          </div>
        </div>
      </section>

      {/* Benefits Section: With ₦1,000, you can get... */}
      <section id="system" className="py-14 lg:py-16 border-t border-slate-900 bg-[#0C0E16] studio-bg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-4xl mx-auto mb-10 lg:mb-12">
            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight text-slate-100 pb-1">
              With{' '}
              <span className="bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 bg-clip-text text-transparent">
                ₦1,000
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
                desc: 'New Subs Daily/1k Subs in a Year',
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

      {/* How Gen V Works Section — 3D African Creator Animation Showcase */}
      <section id="beyond" className="py-14 lg:py-16 border-t border-slate-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-4xl mx-auto mb-10 lg:mb-12">
            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight text-slate-100">
              This is how Gen V works
            </h2>
          </div>

          <div className="max-md:rounded-2xl max-md:border max-md:border-slate-800 max-md:bg-[#11131C] max-md:px-3.5 max-md:py-4 sm:max-md:p-5 max-md:divide-y max-md:divide-slate-800/80 max-md:shadow-xl studio-surface-mobile md:grid md:grid-cols-3 md:gap-5 lg:gap-6">
            {[
              {
                step: '01',
                accent: 'from-rose-500/20 to-rose-500/5 border-rose-500/35 text-rose-300',
                img: '/images/how-genv-works-grow.jpg',
                alt: '3D animated African content creator smiling headshot in a dark studio',
                title: 'We Grow Together',
                desc: 'Support other creators through your daily subscriber assignments, while other creators are assigned to discover your channel and support your growth.',
              },
              {
                step: '02',
                accent: 'from-amber-500/20 to-amber-500/5 border-amber-500/35 text-amber-300',
                img: '/images/how-genv-works-handshake.jpg',
                alt: '3D animated African creators clasping hands in a supportive handshake',
                title: 'We Stand by Each Other',
                desc: 'You get assigned to watch 2 Videos/Week and 2 Creators get assigned to watch your video/Week',
              },
              {
                step: '03',
                accent: 'from-emerald-500/20 to-emerald-500/5 border-emerald-500/35 text-emerald-300',
                img: '/images/how-genv-works-headset.jpg',
                alt: '3D animated African female creator with braids wearing studio headset',
                title: 'We Put in the Hard Work Together',
                desc: 'Network with other creators, be supportive and be supported; Gen V is a community of creators who work hard and smart together.',
              },
            ].map((item, idx) => {
              const isReversedOnMobile = idx === 1;
              return (
                <div
                  key={item.step}
                  className="max-md:grid max-md:grid-cols-2 max-md:items-center max-md:gap-3.5 sm:max-md:gap-5 max-md:py-4 sm:max-md:py-5 max-md:first:pt-0 max-md:last:pb-0 md:rounded-2xl md:border md:border-slate-800 md:bg-[#11131C] md:overflow-hidden md:hover:border-slate-700 transition md:flex md:flex-col md:shadow-xl studio-surface-md"
                >
                  <div
                    className={`${
                      isReversedOnMobile ? 'max-md:order-2' : 'max-md:order-1'
                    } relative w-full overflow-hidden bg-slate-950 max-md:rounded-xl max-md:border max-md:border-slate-800/80 md:aspect-[4/3]`}
                  >
                    <img
                      src={item.img}
                      alt={item.alt}
                      className="w-full max-md:h-auto block md:h-full md:object-cover md:object-center"
                      loading="lazy"
                    />
                    <span
                      className={`absolute max-md:top-2 max-md:left-2 max-md:px-2 max-md:py-0.5 max-md:rounded-md max-md:text-sm md:top-3.5 md:left-3.5 md:px-2.5 md:py-1 md:rounded-lg md:text-xs font-black tracking-wider bg-gradient-to-br backdrop-blur-md border ${item.accent}`}
                    >
                      {item.step}
                    </span>
                  </div>

                  <div
                    className={`${
                      isReversedOnMobile ? 'max-md:order-1' : 'max-md:order-2'
                    } min-w-0 md:p-6 md:flex-1 md:flex md:flex-col`}
                  >
                    <h3 className="max-md:text-sm sm:max-md:text-base md:text-xl font-extrabold text-slate-100 max-md:leading-snug max-md:mb-1 md:mb-2">
                      {item.title}
                    </h3>
                    <p className="max-md:text-xs sm:max-md:text-sm md:text-base text-slate-400 max-md:leading-snug sm:max-md:leading-relaxed md:leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-10 border-t border-slate-900 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <BrandLogo size="sm" />
          <div>
            Gen V gives creators the systems and tools to stay consistent, grow against all odds, and gain new YouTube subscribers every day for 365 days.
          </div>
          <div className="flex items-center gap-4">
            <span>NDPA Compliant · 18+ Creator Community</span>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <div className="flex items-center gap-4">
              <a
                href="/privacy-policy"
                className="text-slate-400 hover:text-rose-400 underline underline-offset-2 transition"
              >
                Privacy Policy
              </a>
              <a
                href="/terms"
                className="text-slate-400 hover:text-rose-400 underline underline-offset-2 transition"
              >
                Terms of Service
              </a>
            </div>
            <div>
              <span className="text-slate-600">Get in Touch: </span>
              <a
                href="mailto:hello@joingenv.com"
                className="text-slate-400 hover:text-rose-400 underline underline-offset-2 transition"
              >
                hello@joingenv.com
              </a>
            </div>
          </div>
        </div>
      </footer>

      {/* Auth Modal (Real Google OAuth 2.0 + OpenID Connect Sign In / Create Account) */}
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

            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 mb-5 text-xs font-bold studio-surface-muted">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                }}
                className={`py-2.5 px-2 rounded-lg transition leading-tight ${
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
                }}
                className={`py-2.5 px-2 rounded-lg transition leading-tight ${
                  authMode === 'login' ? 'bg-rose-600 text-white keep-white' : 'text-slate-400'
                }`}
              >
                Sign in
              </button>
            </div>

            {authError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 leading-relaxed">
                {authError}
              </div>
            )}

            {authMode === 'register' ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-300 space-y-1.5">
                  <div className="font-semibold text-white flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    Authentic Google Account Verification
                  </div>
                  <p className="text-slate-400 leading-relaxed">
                    Create your GEN V creator account using Google OAuth 2.0. You will be redirected directly to Google&apos;s official authorization screen — GEN V never asks for your Google password.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Referrer&apos;s Phone Number <span className="text-slate-500 font-normal">(Optional)</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="tel"
                      value={referrerPhone}
                      onChange={(e) => setReferrerPhone(e.target.value)}
                      placeholder="Optional — e.g. +234 803 000 0000"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-rose-500"
                    />
                  </div>
                  <p className="text-sm text-slate-500 mt-1">
                    Were you invited by an existing GEN V creator? Enter their registered phone number so they earn +1 referral credit once your subscription is verified.
                  </p>
                </div>

                <GoogleAuthButton
                  intent="register"
                  referrerPhone={referrerPhone.trim()}
                  variant="brand"
                  onError={(msg) => setAuthError(msg)}
                />
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-200/90 leading-relaxed">
                    <span className="font-bold text-amber-300">IMPORTANT:</span> Use the Google account linked to your YouTube channel to create your Gen V account. You will need to use this same Google account again when connecting and verifying your YouTube channel in Step 3.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-300 space-y-1.5">
                  <div className="font-semibold text-white flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    Sign in to Your GEN V Account
                  </div>
                  <p className="text-slate-400 leading-relaxed">
                    Sign in securely with the Google account linked to your GEN V membership, Pod Leader, or Admin workspace.
                  </p>
                </div>

                {forgotMode ? (
                  <div className="space-y-4">
                    <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-300 space-y-1.5">
                      <div className="font-semibold text-white flex items-center gap-1.5">
                        <Mail className="w-4 h-4 text-amber-400" />
                        Reset Your Password
                      </div>
                      <p className="text-slate-400 leading-relaxed">
                        Enter the email address linked to your GEN V account. We'll send a secure, time-limited reset link.
                      </p>
                    </div>
                    <form onSubmit={handleForgotPassword} className="space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1">Email</label>
                        <input
                          type="email"
                          required
                          value={forgotEmail}
                          onChange={(e) => setForgotEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-rose-500"
                        />
                      </div>
                      {forgotStatus && (
                        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
                          {forgotStatus}
                        </div>
                      )}
                      <button
                        type="submit"
                        disabled={forgotLoading}
                        className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white keep-white text-sm font-bold transition"
                      >
                        {forgotLoading ? 'Sending…' : 'Send reset link'}
                      </button>
                    </form>
                    <button
                      onClick={() => {
                        setForgotMode(false);
                        setForgotStatus(null);
                      }}
                      className="text-xs font-semibold text-slate-400 hover:text-white transition"
                    >
                      ← Back to sign in
                    </button>
                  </div>
                ) : (
                  <>
                    <GoogleAuthButton
                      intent="login"
                      variant="light"
                      onError={(msg) => setAuthError(msg)}
                    />
                    <button
                      onClick={() => setForgotMode(true)}
                      className="text-xs font-semibold text-slate-400 hover:text-rose-400 transition"
                    >
                      Forgot password?
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
