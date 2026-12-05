import React, { useState } from 'react';
import {
  CheckCircle2,
  PlaySquare,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Search,
  LogOut,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

interface OnboardingProps {
  user: any;
  niches: any[];
  tracks: any[];
  onUpdatedUser: (u: any) => void;
  onLogout: () => void;
}

export function OnboardingWizard({
  user,
  niches,
  tracks,
  onUpdatedUser,
  onLogout,
}: OnboardingProps) {
  const [step, setStep] = useState<number>(Math.min(5, Math.max(1, user?.onboarding_step || 1)));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Step 1 state
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [displayName, setDisplayName] = useState(user?.display_name || '');
  const [country, setCountry] = useState(user?.country || 'Nigeria');
  const [city, setCity] = useState(user?.city || 'Ibadan');
  const [timezone, setTimezone] = useState(user?.timezone || 'Africa/Lagos');
  const [phone, setPhone] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [bio, setBio] = useState(user?.bio || '');
  const [adultConfirmed, setAdultConfirmed] = useState(Boolean(user?.adult_confirmed));
  const [ndpaConsent, setNdpaConsent] = useState(Boolean(user?.ndpa_consent));
  const [termsAccepted, setTermsAccepted] = useState(Boolean(user?.terms_accepted));

  // Step 2 state
  const [channelUrl, setChannelUrl] = useState(user?.channel_url || '');
  const [channelName, setChannelName] = useState(user?.channel_name || '');
  const [channelHandle, setChannelHandle] = useState(user?.channel_handle || '');
  const [channelDesc, setChannelDesc] = useState('');
  const [primaryNicheId, setPrimaryNicheId] = useState<number>(
    user?.primary_niche_id || niches?.[0]?.id || 1
  );

  // Step 3 state
  const [verificationMode, setVerificationMode] = useState<'OAUTH_API' | 'MANUAL_ADMIN'>('MANUAL_ADMIN');

  // Step 4 state
  const [baselineSubs, setBaselineSubs] = useState<number>(user?.subscribers_count || 0);
  const [baselineWatchHours, setBaselineWatchHours] = useState<number>(user?.watch_hours || 0);
  const [baselineShortsViews, setBaselineShortsViews] = useState<number>(user?.shorts_views || 0);
  const [baselineVideos, setBaselineVideos] = useState<number>(user?.videos_count || 0);
  const [personalWhy, setPersonalWhy] = useState('');

  // Step 5 state
  const [selectedNiches, setSelectedNiches] = useState<number[]>([
    user?.primary_niche_id || niches?.[0]?.id || 1,
  ]);
  const [trackId, setTrackId] = useState<number>(tracks?.[0]?.id || 1);
  const [postingFreq, setPostingFreq] = useState<number>(4);
  const [openToCollab, setOpenToCollab] = useState(true);
  const [openToMentor, setOpenToMentor] = useState(false);

  const targetDatePreview = new Date(Date.now() + 360 * 24 * 3600 * 1000).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  async function handleLookupChannel() {
    if (!channelUrl.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/youtube/lookup', {
        method: 'POST',
        body: JSON.stringify({ channelInput: channelUrl }),
      });
      setChannelUrl(res.channelUrl);
      setChannelName(res.channelName);
      setChannelHandle(res.channelHandle);
      if (res.description) setChannelDesc(res.description);
      if (res.subscribersCount) setBaselineSubs(res.subscribersCount);
      if (res.videosCount) setBaselineVideos(res.videosCount);
      setNotice(
        res.source === 'YOUTUBE_DATA_API'
          ? 'Synced live channel stats from YouTube Data API v3!'
          : res.apiMessage || 'Parsed channel details cleanly.'
      );
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleCheckOAuth() {
    setError(null);
    try {
      const res = await apiFetch('/youtube/oauth-url', { method: 'POST' });
      if (res.configured && res.authUrl) {
        window.location.href = res.authUrl;
      } else {
        setVerificationMode('OAUTH_API');
        setNotice(
          res.fallbackNote ||
            'Channel linked! You can also switch between OAuth sync and screenshot proof anytime.'
        );
      }
    } catch (err: any) {
      setError(err.message);
    }
  }

  function toggleNicheSelection(id: number) {
    setSelectedNiches((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id]
    );
  }

  async function submitCurrentStep() {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      let payload: any = {};
      if (step === 1) {
        payload = {
          fullName,
          displayName,
          country,
          city,
          timezone,
          phone,
          dateOfBirth: dateOfBirth || null,
          bio,
          adultConfirmed,
          ndpaConsent,
          termsAccepted,
        };
      } else if (step === 2) {
        const nicheObj = niches.find((n) => n.id === Number(primaryNicheId));
        payload = {
          channelUrl,
          channelName,
          channelHandle,
          description: channelDesc,
          category: nicheObj?.name || 'General',
          primaryNicheId,
        };
        if (!selectedNiches.includes(Number(primaryNicheId))) {
          setSelectedNiches([Number(primaryNicheId), ...selectedNiches]);
        }
      } else if (step === 3) {
        payload = { verificationMode };
      } else if (step === 4) {
        payload = {
          baselineSubscribers: baselineSubs,
          baselineWatchHours,
          baselineShortsViews,
          baselineVideosCount: baselineVideos,
          personalWhy,
        };
      } else if (step === 5) {
        payload = {
          selectedNicheIds: selectedNiches,
          trackId,
          postingFrequencyMonthly: postingFreq,
          openToCollab,
          openToMentor,
          activateMembership: true,
        };
      }

      const res = await apiFetch('/onboarding/step', {
        method: 'POST',
        body: JSON.stringify({ step, data: payload }),
      });

      if (step < 5) {
        setStep(step + 1);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        onUpdatedUser(res.user);
      }
    } catch (err: any) {
      setError(err.message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setLoading(false);
    }
  }

  const stepsMeta = [
    { num: 1, title: 'Creator Identity' },
    { num: 2, title: 'YouTube Channel' },
    { num: 3, title: 'Connect & Verify' },
    { num: 4, title: 'Starting Baseline' },
    { num: 5, title: 'Niches & Pod Launch' },
  ];

  return (
    <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100 py-8 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <BrandLogo size="md" showTagline />
          <button
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white px-3 py-1.5 rounded-lg border border-slate-800"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>

        {/* Stepper Header */}
        <div className="grid grid-cols-5 gap-2 mb-8">
          {stepsMeta.map((s) => {
            const active = s.num === step;
            const done = s.num < step;
            return (
              <div
                key={s.num}
                className={`p-2.5 rounded-xl border text-center transition ${
                  active
                    ? 'border-rose-500 bg-rose-500/10 text-white'
                    : done
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-slate-800 bg-[#11131C] text-slate-500 studio-surface'
                }`}
              >
                <div className="text-[11px] font-bold">Step {s.num}</div>
                <div className="text-xs font-semibold truncate mt-0.5 hidden sm:block">{s.title}</div>
              </div>
            );
          })}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 sm:p-8 shadow-2xl studio-surface">
          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
              {error}
            </div>
          )}
          {notice && (
            <div className="mb-5 p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">
              {notice}
            </div>
          )}

          {/* STEP 1 */}
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-2xl font-black">Step 1 — Creator Profile & Consents</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Your timezone anchors your daily 11:59 PM action window. Your phone number is AES-256 encrypted and visible only to your Pod Leader and Admins.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Full Name *</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                    placeholder="e.g. Tunde Adeyemi"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Creator Display Name *</label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                    placeholder="e.g. Tunde Codes & AI"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Country</label>
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">City / Location</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Time Zone *</label>
                  <select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  >
                    <option value="Africa/Lagos">Africa/Lagos (WAT, UTC+1)</option>
                    <option value="Africa/Accra">Africa/Accra (GMT, UTC+0)</option>
                    <option value="Africa/Nairobi">Africa/Nairobi (EAT, UTC+3)</option>
                    <option value="Europe/London">Europe/London</option>
                    <option value="America/New_York">America/New_York</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    WhatsApp / Phone Number (Encrypted)
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+234 803 000 0000"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Short Creator Bio</label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="What kind of value do your videos bring to viewers?"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm leading-relaxed min-h-[84px]"
                />
              </div>

              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5 text-xs studio-surface-muted">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adultConfirmed}
                    onChange={(e) => setAdultConfirmed(e.target.checked)}
                    className="mt-0.5 accent-rose-500"
                  />
                  <span>I confirm that I am at least <strong>18 years of age</strong> and own an active or newly created YouTube channel.</span>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ndpaConsent}
                    onChange={(e) => setNdpaConsent(e.target.checked)}
                    className="mt-0.5 accent-rose-500"
                  />
                  <span>I consent to data processing in accordance with the <strong>Nigeria Data Protection Act (NDPA)</strong> and GEN V Privacy Policy.</span>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(e) => setTermsAccepted(e.target.checked)}
                    className="mt-0.5 accent-rose-500"
                  />
                  <span>I accept the <strong>GEN V Community Rulebook (v1.0)</strong>, including authentic peer discovery, 11:59 PM daily commitments, and zero-tolerance content rules.</span>
                </label>
              </div>
            </div>
          )}

          {/* STEP 2 */}
          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-2xl font-black">Step 2 — Your YouTube Channel</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Paste your channel URL or @handle to auto-extract or sync public channel metadata.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  YouTube Channel URL or @Handle *
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={channelUrl}
                    onChange={(e) => setChannelUrl(e.target.value)}
                    placeholder="https://www.youtube.com/@YourChannel"
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                  <button
                    type="button"
                    onClick={handleLookupChannel}
                    disabled={loading}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold flex items-center gap-1.5 text-white keep-white shrink-0"
                  >
                    <Search className="w-3.5 h-3.5" /> Lookup
                  </button>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Channel Name *</label>
                  <input
                    type="text"
                    value={channelName}
                    onChange={(e) => setChannelName(e.target.value)}
                    placeholder="Your YouTube Channel Title"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Primary Niche *</label>
                  <select
                    value={primaryNicheId}
                    onChange={(e) => setPrimaryNicheId(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  >
                    {niches.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Channel Description</label>
                <textarea
                  rows={3}
                  value={channelDesc}
                  onChange={(e) => setChannelDesc(e.target.value)}
                  placeholder="What can peers expect when they discover your channel?"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>
            </div>
          )}

          {/* STEP 3 */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="text-center py-2">
                <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center mx-auto mb-4">
                  <PlaySquare className="w-8 h-8 text-rose-500" />
                </div>
                <h2 className="text-2xl font-black uppercase tracking-tight">
                  Connect Your YouTube Channel
                </h2>
                <p className="text-sm text-slate-400 max-w-lg mx-auto mt-2">
                  Your YouTube connection allows GEN V to verify your channel and synchronize permitted YouTube information automatically.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div
                  onClick={() => setVerificationMode('OAUTH_API')}
                  className={`p-4 rounded-2xl border cursor-pointer transition ${
                    verificationMode === 'OAUTH_API'
                      ? 'border-rose-500 bg-rose-500/10'
                      : 'border-slate-800 bg-slate-950/60 studio-surface-muted'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-rose-400 uppercase">Option A · OAuth Sync</span>
                    {verificationMode === 'OAUTH_API' && <CheckCircle2 className="w-4 h-4 text-rose-400" />}
                  </div>
                  <div className="font-bold text-sm mb-1">Connect YouTube via Google</div>
                  <p className="text-xs text-slate-400 mb-3">
                    Enables automatic subscription verification and channel stats sync.
                  </p>
                  <button
                    type="button"
                    onClick={handleCheckOAuth}
                    className="w-full py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-bold"
                  >
                    Connect YouTube
                  </button>
                </div>

                <div
                  onClick={() => setVerificationMode('MANUAL_ADMIN')}
                  className={`p-4 rounded-2xl border cursor-pointer transition ${
                    verificationMode === 'MANUAL_ADMIN'
                      ? 'border-emerald-500 bg-emerald-500/10'
                      : 'border-slate-800 bg-slate-950/60 studio-surface-muted'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-emerald-400 uppercase">Option B · Manual Fallback</span>
                    {verificationMode === 'MANUAL_ADMIN' && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    )}
                  </div>
                  <div className="font-bold text-sm mb-1">Channel URL + Proof Review</div>
                  <p className="text-xs text-slate-400">
                    No Google OAuth needed. Verify daily subscriptions using quick proof reviewed by your Pod Leader.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4 */}
          {step === 4 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-2xl font-black">Step 4 — Current Channel Baseline</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Record your starting point today so GEN V accurately tracks every milestone from Day 1 to Day 360.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Current Subscribers</label>
                  <input
                    type="number"
                    min={0}
                    value={baselineSubs}
                    onChange={(e) => setBaselineSubs(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Current Watch Hours</label>
                  <input
                    type="number"
                    min={0}
                    value={baselineWatchHours}
                    onChange={(e) => setBaselineWatchHours(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Total Shorts Views</label>
                  <input
                    type="number"
                    min={0}
                    value={baselineShortsViews}
                    onChange={(e) => setBaselineShortsViews(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Published Videos Count</label>
                  <input
                    type="number"
                    min={0}
                    value={baselineVideos}
                    onChange={(e) => setBaselineVideos(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-emerald-400 uppercase">360-Day Target Milestone Date</div>
                  <div className="text-sm text-slate-300 mt-0.5">
                    Auto-calculated from membership approval: <strong>{targetDatePreview}</strong>
                  </div>
                </div>
                <Sparkles className="w-6 h-6 text-emerald-400" />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Your Personal "Why" (Displayed on your Growth Roadmap)
                </label>
                <input
                  type="text"
                  value={personalWhy}
                  onChange={(e) => setPersonalWhy(e.target.value)}
                  placeholder="Why are you committed to hitting 1,000+ subscribers this year?"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>
            </div>
          )}

          {/* STEP 5 */}
          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-2xl font-black">Step 5 — "I Create About" & Pod Launch</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Select your content niches ({niches.length} available), choose your publishing track, and commit to at least 4 uploads/month.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">
                  Select 1–5 Niches You Create About ({selectedNiches.length} selected)
                </label>
                <div className="max-h-48 overflow-y-auto p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap gap-1.5 studio-surface-muted">
                  {niches.map((n) => {
                    const active = selectedNiches.includes(n.id);
                    return (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => toggleNicheSelection(n.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                          active
                            ? 'bg-rose-600 text-white keep-white border-rose-500'
                            : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        {n.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Content Track</label>
                  <select
                    value={trackId}
                    onChange={(e) => setTrackId(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  >
                    {tracks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} (Min {t.min_uploads_per_month}/mo)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Average Uploads Per Month (Min 4) *
                  </label>
                  <input
                    type="number"
                    min={4}
                    max={60}
                    value={postingFreq}
                    onChange={(e) => setPostingFreq(Math.max(4, Number(e.target.value)))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-5 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={openToCollab}
                    onChange={(e) => setOpenToCollab(e.target.checked)}
                    className="accent-rose-500"
                  />
                  <span>Open to Creator Collaborations</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={openToMentor}
                    onChange={(e) => setOpenToMentor(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <span>Available to Mentor Newer Creators</span>
                </label>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-4 studio-surface-muted">
                <div className="flex items-center gap-3">
                  <ShieldCheck className="w-6 h-6 text-emerald-400 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-100">
                      ₦500 / Month Social Enterprise Membership
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Activates your Pod placement + 3 daily peer assignments immediately.
                    </div>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-bold">
                  Included
                </span>
              </div>
            </div>
          )}

          {/* Footer Controls */}
          <div className="mt-8 pt-5 border-t border-slate-800 flex items-center justify-between">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep(step - 1)}
                className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-bold flex items-center gap-1.5 hover:bg-slate-800/60"
              >
                <ArrowLeft className="w-4 h-4" /> Previous
              </button>
            ) : (
              <div />
            )}

            <button
              type="button"
              onClick={submitCurrentStep}
              disabled={loading}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white text-sm font-bold flex items-center gap-2 shadow-lg shadow-rose-600/25 hover:brightness-110 transition"
            >
              {loading
                ? 'Saving…'
                : step < 5
                ? 'Save & Continue'
                : 'Complete Onboarding & Enter GEN V'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
