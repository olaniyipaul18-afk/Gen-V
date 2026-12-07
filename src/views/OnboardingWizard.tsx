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
import { SUPPORTED_TIMEZONES, validateClientPhone } from '../lib/timezones';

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

  // Step 1 state — all mandatory except altPhone
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [displayName, setDisplayName] = useState(user?.display_name || '');
  const [country, setCountry] = useState(user?.country || 'Nigeria');
  const [city, setCity] = useState(user?.city || '');
  const [timezone, setTimezone] = useState(user?.timezone || 'Africa/Lagos');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [altPhone, setAltPhone] = useState('');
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
  const [baselineSubs, setBaselineSubs] = useState<string>(String(user?.subscribers_count ?? 0));
  const [baselineWatchHours, setBaselineWatchHours] = useState<string>(String(user?.watch_hours ?? 0));
  const [baselineShortsViews, setBaselineShortsViews] = useState<string>(String(user?.shorts_views ?? 0));
  const [baselineVideos, setBaselineVideos] = useState<string>(String(user?.videos_count ?? 0));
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
    if (!channelUrl.trim()) {
      setError('Enter your YouTube channel URL or @handle first.');
      return;
    }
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
      if (res.subscribersCount) setBaselineSubs(String(res.subscribersCount));
      if (res.videosCount) setBaselineVideos(String(res.videosCount));
      setNotice(res.note || 'Channel details retrieved.');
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
        setNotice(res.fallbackNote || 'Channel connection preference saved.');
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

  function validateCurrentStep(): string | null {
    if (step === 1) {
      if (!fullName.trim() || fullName.trim().length < 2) return 'Full name is required.';
      if (!displayName.trim() || displayName.trim().length < 2) return 'Creator display name is required.';
      if (!country.trim() || country.trim().length < 2) return 'Country is required.';
      if (!city.trim() || city.trim().length < 2) return 'City is required.';
      if (!timezone.trim()) return 'Timezone is required.';

      const wpCheck = validateClientPhone(whatsappPhone, true, 'WhatsApp Phone Number');
      if (!wpCheck.valid) return wpCheck.error || 'WhatsApp Phone Number is required.';

      const altCheck = validateClientPhone(altPhone, false, 'Alternative Phone Number');
      if (!altCheck.valid) return altCheck.error || 'Enter a valid Alternative Phone Number or leave it blank.';

      if (!bio.trim() || bio.trim().length < 10) {
        return 'Please tell us about your channel (at least 10 characters).';
      }
      if (!adultConfirmed || !ndpaConsent || !termsAccepted) {
        return 'Please confirm all three eligibility and community rule checkboxes to continue.';
      }
    } else if (step === 2) {
      if (!channelUrl.trim()) return 'YouTube channel URL or @handle is required.';
      if (!channelName.trim() || channelName.trim().length < 2) return 'Channel name is required.';
      if (!primaryNicheId) return 'Primary niche is required.';
      if (!(channelDesc.trim() || bio.trim())) return 'Channel description is required.';
    } else if (step === 4) {
      if (
        baselineSubs.trim() === '' ||
        baselineWatchHours.trim() === '' ||
        baselineShortsViews.trim() === '' ||
        baselineVideos.trim() === ''
      ) {
        return 'All channel baseline numbers are required (enter 0 if starting fresh).';
      }
      if (!personalWhy.trim() || personalWhy.trim().length < 5) {
        return 'Please share your growth goal motivation.';
      }
    } else if (step === 5) {
      if (selectedNiches.length === 0) return 'Select at least one niche.';
      if (!trackId) return 'Select a content track.';
      if (!postingFreq || postingFreq < 4) return 'Minimum upload commitment is 4 videos per month.';
    }
    return null;
  }

  async function submitCurrentStep() {
    setError(null);
    setNotice(null);

    const validationError = validateCurrentStep();
    if (validationError) {
      setError(validationError);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setLoading(true);
    try {
      let payload: any = {};
      if (step === 1) {
        payload = {
          fullName: fullName.trim(),
          displayName: displayName.trim(),
          country: country.trim(),
          city: city.trim(),
          timezone,
          whatsappPhone: whatsappPhone.trim(),
          altPhone: altPhone.trim(),
          bio: bio.trim(),
          adultConfirmed,
          ndpaConsent,
          termsAccepted,
        };
        if (!channelDesc.trim()) {
          setChannelDesc(bio.trim());
        }
      } else if (step === 2) {
        const nicheObj = niches.find((n) => n.id === Number(primaryNicheId));
        payload = {
          channelUrl: channelUrl.trim(),
          channelName: channelName.trim(),
          channelHandle: channelHandle.trim(),
          description: (channelDesc.trim() || bio.trim()),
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
          baselineSubscribers: Number(baselineSubs),
          baselineWatchHours: Number(baselineWatchHours),
          baselineShortsViews: Number(baselineShortsViews),
          baselineVideosCount: Number(baselineVideos),
          personalWhy: personalWhy.trim(),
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
    { num: 1, title: 'Profile' },
    { num: 2, title: 'Channel' },
    { num: 3, title: 'Verification' },
    { num: 4, title: 'Baseline' },
    { num: 5, title: 'Pod & Plan' },
  ];

  return (
    <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100 py-8 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <BrandLogo size="md" />
          <button
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white px-3 py-1.5 rounded-lg border border-slate-800"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </button>
        </div>

        {/* Stepper Header */}
        <div className="grid grid-cols-5 gap-2 mb-6">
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
                <div className="text-[11px] font-medium">Step {s.num}</div>
                <div className="text-xs truncate mt-0.5 hidden sm:block">{s.title}</div>
              </div>
            );
          })}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#11131C] p-5 sm:p-8 shadow-xl studio-surface">
          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-500/12 border border-rose-500/35 text-xs text-rose-300">
              {error}
            </div>
          )}
          {notice && (
            <div className="mb-5 p-3.5 rounded-xl bg-emerald-500/12 border border-emerald-500/35 text-xs text-emerald-300">
              {notice}
            </div>
          )}

          {/* STEP 1 */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-semibold">Step 1 — Creator Profile</h2>
                <span className="text-[11px] text-slate-400">* Required fields</span>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                    placeholder="e.g. Tunde Adeyemi"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Creator Display Name *</label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                    placeholder="e.g. Tunde Codes & AI"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Country *</label>
                  <input
                    type="text"
                    required
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="e.g. Nigeria"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">City *</label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g. Lagos"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-300 mb-1">Time Zone *</label>
                  <select
                    required
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  >
                    {SUPPORTED_TIMEZONES.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    WhatsApp Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    placeholder="+234 803 000 0000"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Alternative Phone Number <span className="text-slate-500 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="tel"
                    value={altPhone}
                    onChange={(e) => setAltPhone(e.target.value)}
                    placeholder="+234 809 000 0000"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Tell us about your Channel *
                </label>
                <textarea
                  rows={3}
                  required
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Describe what your YouTube channel covers, the topics you make videos about, and who your videos are for."
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm leading-relaxed min-h-[88px]"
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
                  <span>I confirm that I am at least 18 years old and manage a YouTube channel. *</span>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ndpaConsent}
                    onChange={(e) => setNdpaConsent(e.target.checked)}
                    className="mt-0.5 accent-rose-500"
                  />
                  <span>I consent to account data processing in line with the Nigeria Data Protection Act (NDPA). *</span>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(e) => setTermsAccepted(e.target.checked)}
                    className="mt-0.5 accent-rose-500"
                  />
                  <span>I accept the GEN V Community Rules, daily action standards, and content policies. *</span>
                </label>
              </div>
            </div>
          )}

          {/* STEP 2 */}
          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-semibold">Step 2 — YouTube Channel</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Enter your YouTube channel URL or @handle to connect your channel details.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  YouTube Channel URL or @Handle *
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={channelUrl}
                    onChange={(e) => setChannelUrl(e.target.value)}
                    placeholder="https://www.youtube.com/@YourChannel"
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                  <button
                    type="button"
                    onClick={handleLookupChannel}
                    disabled={loading}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium flex items-center gap-1.5 text-white keep-white shrink-0"
                  >
                    <Search className="w-3.5 h-3.5" /> Fetch
                  </button>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Channel Name *</label>
                  <input
                    type="text"
                    required
                    value={channelName}
                    onChange={(e) => setChannelName(e.target.value)}
                    placeholder="Your YouTube channel title"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Primary Niche *</label>
                  <select
                    required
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
                <label className="block text-xs font-medium text-slate-300 mb-1">Channel Summary *</label>
                <textarea
                  rows={3}
                  required
                  value={channelDesc}
                  onChange={(e) => setChannelDesc(e.target.value)}
                  placeholder="Briefly describe what viewers will find on your channel."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>
            </div>
          )}

          {/* STEP 3 */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="text-center py-2">
                <div className="w-12 h-12 rounded-2xl bg-rose-500/12 border border-rose-500/30 flex items-center justify-center mx-auto mb-3">
                  <PlaySquare className="w-6 h-6 text-rose-500" />
                </div>
                <h2 className="text-xl font-semibold">Step 3 — Channel Verification</h2>
                <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto mt-1.5">
                  Choose how GEN V connects to your YouTube channel for central subscription and channel verification.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div
                  onClick={() => setVerificationMode('OAUTH_API')}
                  className={`p-4 rounded-xl border cursor-pointer transition ${
                    verificationMode === 'OAUTH_API'
                      ? 'border-rose-500 bg-rose-500/10'
                      : 'border-slate-800 bg-slate-950/60 studio-surface-muted'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-rose-400">Google OAuth</span>
                    {verificationMode === 'OAUTH_API' && <CheckCircle2 className="w-4 h-4 text-rose-400" />}
                  </div>
                  <div className="font-medium text-sm mb-1">Link via Google Account</div>
                  <p className="text-xs text-slate-400 mb-3">
                    Allows direct YouTube subscription and channel verification via YouTube API.
                  </p>
                  <button
                    type="button"
                    onClick={handleCheckOAuth}
                    className="w-full py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-medium"
                  >
                    Connect Google Account
                  </button>
                </div>

                <div
                  onClick={() => setVerificationMode('MANUAL_ADMIN')}
                  className={`p-4 rounded-xl border cursor-pointer transition ${
                    verificationMode === 'MANUAL_ADMIN'
                      ? 'border-emerald-500 bg-emerald-500/10'
                      : 'border-slate-800 bg-slate-950/60 studio-surface-muted'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-emerald-400">Standard Channel Link</span>
                    {verificationMode === 'MANUAL_ADMIN' && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    )}
                  </div>
                  <div className="font-medium text-sm mb-1">Verify via Channel URL</div>
                  <p className="text-xs text-slate-400">
                    Uses GEN V’s central verification system with your public YouTube channel URL.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4 */}
          {step === 4 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-semibold">Step 4 — Starting Baseline</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Enter your current channel numbers so your 360-day progress is tracked accurately.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Current Subscribers *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={baselineSubs}
                    onChange={(e) => setBaselineSubs(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Current Watch Hours *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={baselineWatchHours}
                    onChange={(e) => setBaselineWatchHours(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Total Shorts Views *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={baselineShortsViews}
                    onChange={(e) => setBaselineShortsViews(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Published Videos Count *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={baselineVideos}
                    onChange={(e) => setBaselineVideos(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between">
                <div>
                  <div className="text-xs font-medium text-emerald-400">360-Day Target Date</div>
                  <div className="text-xs text-slate-300 mt-0.5">
                    Target milestone date: <strong>{targetDatePreview}</strong>
                  </div>
                </div>
                <Sparkles className="w-5 h-5 text-emerald-400" />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Your Growth Goal Motivation *
                </label>
                <input
                  type="text"
                  required
                  value={personalWhy}
                  onChange={(e) => setPersonalWhy(e.target.value)}
                  placeholder="Why is reaching 1,000 subscribers important for your channel?"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>
            </div>
          )}

          {/* STEP 5 */}
          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-semibold">Step 5 — Content Niches & Membership</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Choose your niches, select your publishing track, and activate your Pod placement.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-2">
                  Select 1–5 Content Niches * ({selectedNiches.length} selected)
                </label>
                <div className="max-h-44 overflow-y-auto p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap gap-1.5 studio-surface-muted">
                  {niches.map((n) => {
                    const active = selectedNiches.includes(n.id);
                    return (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => toggleNicheSelection(n.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition ${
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
                  <label className="block text-xs font-medium text-slate-300 mb-1">Content Track *</label>
                  <select
                    required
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
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Monthly Upload Goal (Min 4) *
                  </label>
                  <input
                    type="number"
                    min={4}
                    max={60}
                    required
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
                  <span>Open to collaborations</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={openToMentor}
                    onChange={(e) => setOpenToMentor(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <span>Available to mentor newer creators</span>
                </label>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-4 studio-surface-muted">
                <div className="flex items-center gap-3">
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                  <div>
                    <div className="text-xs font-medium text-slate-100">
                      ₦1,000 / Month Membership
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Activates your Pod placement and three daily peer assignments.
                    </div>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/12 text-emerald-400 text-xs font-medium">
                  Active
                </span>
              </div>
            </div>
          )}

          {/* Footer Controls */}
          <div className="mt-8 pt-5 border-t border-slate-800 flex items-center justify-between">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(step - 1);
                }}
                className="px-4 py-2 rounded-xl border border-slate-800 text-xs font-medium flex items-center gap-1.5 hover:bg-slate-800/60"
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
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-sm font-medium flex items-center gap-2 transition"
            >
              {loading
                ? 'Saving…'
                : step < 5
                  ? 'Save & continue'
                  : 'Complete setup'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
