import React, { useEffect, useState } from 'react';
import {
  GraduationCap,
  Calendar,
  Handshake,
  Trophy,
  MessageSquare,
  CheckCircle2,
  MapPin,
  Clock,
  ThumbsUp,
  Plus,
  Send,
  ExternalLink,
} from 'lucide-react';
import { RankBadge } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

export function AcademyAndCommunityView({ niches }: { niches: any[] }) {
  const [tab, setTab] = useState<'academy' | 'events' | 'collabs' | 'challenges' | 'discussions'>('academy');
  const [hub, setHub] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Forms state
  const [newCollabOpen, setNewCollabOpen] = useState(false);
  const [collabType, setCollabType] = useState('COLLAB_REQUEST');
  const [collabTitle, setCollabTitle] = useState('');
  const [collabLoc, setCollabLoc] = useState('Lagos / Ibadan or Remote');
  const [collabNiche, setCollabNiche] = useState<number>(niches?.[0]?.id || 1);
  const [collabDesc, setCollabDesc] = useState('');

  const [pitchCollabId, setPitchCollabId] = useState<string | null>(null);
  const [pitchMessage, setPitchMessage] = useState('');

  const [entryChallengeId, setEntryChallengeId] = useState<string | null>(null);
  const [entryUrl, setEntryUrl] = useState('');
  const [entryNote, setEntryNote] = useState('');

  const [newThreadOpen, setNewThreadOpen] = useState(false);
  const [threadCategory, setThreadCategory] = useState('Growth Wins');
  const [threadTitle, setThreadTitle] = useState('');
  const [threadBody, setThreadBody] = useState('');
  const [replyTextByThread, setReplyTextByThread] = useState<Record<string, string>>({});

  async function loadHub() {
    try {
      const res = await apiFetch('/community/hub');
      setHub(res);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadHub();
  }, []);

  async function toggleModule(programId: string, moduleIndex: number) {
    await apiFetch(`/community/programs/${programId}/toggle-module`, {
      method: 'POST',
      body: JSON.stringify({ moduleIndex }),
    });
    await loadHub();
  }

  async function handleRsvp(eventId: string, status: 'GOING' | 'INTERESTED') {
    const res = await apiFetch(`/community/events/${eventId}/rsvp`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
    setToast(res.message);
    await loadHub();
  }

  async function handleCreateCollab(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiFetch('/community/collaborations', {
      method: 'POST',
      body: JSON.stringify({
        collabType,
        title: collabTitle,
        nicheId: collabNiche,
        location: collabLoc,
        description: collabDesc,
      }),
    });
    setToast(res.message);
    setNewCollabOpen(false);
    setCollabTitle('');
    setCollabDesc('');
    await loadHub();
  }

  async function handleSendPitch(e: React.FormEvent, id: string) {
    e.preventDefault();
    const res = await apiFetch(`/community/collaborations/${id}/respond`, {
      method: 'POST',
      body: JSON.stringify({ pitchMessage }),
    });
    setToast(res.message);
    setPitchCollabId(null);
    setPitchMessage('');
    await loadHub();
  }

  async function handleSubmitChallenge(e: React.FormEvent, id: string) {
    e.preventDefault();
    const res = await apiFetch(`/community/challenges/${id}/enter`, {
      method: 'POST',
      body: JSON.stringify({ videoOrAssetUrl: entryUrl, submissionNote: entryNote }),
    });
    setToast(res.message);
    setEntryChallengeId(null);
    setEntryUrl('');
    setEntryNote('');
    await loadHub();
  }

  async function handleVoteEntry(entryId: string) {
    await apiFetch(`/community/challenges/entries/${entryId}/vote`, { method: 'POST' });
    await loadHub();
  }

  async function handleCreateThread(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiFetch('/community/threads', {
      method: 'POST',
      body: JSON.stringify({ category: threadCategory, title: threadTitle, body: threadBody }),
    });
    setToast(res.message);
    setNewThreadOpen(false);
    setThreadTitle('');
    setThreadBody('');
    await loadHub();
  }

  async function handleReply(threadId: string) {
    const body = replyTextByThread[threadId]?.trim();
    if (!body) return;
    await apiFetch(`/community/threads/${threadId}/reply`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    });
    setReplyTextByThread((prev) => ({ ...prev, [threadId]: '' }));
    await loadHub();
  }

  async function handleLikeThread(threadId: string) {
    await apiFetch(`/community/threads/${threadId}/like`, { method: 'POST' });
    await loadHub();
  }

  if (loading) {
    return (
      <div className="p-10 rounded-2xl border border-slate-800 bg-[#11131C] text-center text-xs text-slate-400 studio-surface">
        Loading Creator Academy, Conferences & Community Hub…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs font-bold uppercase tracking-wider text-violet-400 mb-1">
          Beyond Subscriber Growth
        </div>
        <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
          Creator Development, Events & Community Hub
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 mt-1">
          Training programmes, physical & virtual conferences, masterclasses, mentorship, collaborations, challenges, and creator discussions.
        </p>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 p-1.5 rounded-2xl bg-[#11131C] border border-slate-800 studio-surface">
        {[
          { id: 'academy', label: 'Training Academy', icon: GraduationCap },
          { id: 'events', label: 'Conferences & Workshops', icon: Calendar },
          { id: 'collabs', label: 'Mentorship & Collabs', icon: Handshake },
          { id: 'challenges', label: 'Creative Challenges', icon: Trophy },
          { id: 'discussions', label: 'Community Discussions', icon: MessageSquare },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as any)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
              tab === t.id
                ? 'bg-rose-600 text-white keep-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <t.icon className="w-3.5 h-3.5" /> {t.label}
          </button>
        ))}
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300 flex justify-between">
          <span>{toast}</span>
          <button onClick={() => setToast(null)}>✕</button>
        </div>
      )}

      {/* TAB 1: TRAINING & CAPACITY DEVELOPMENT ACADEMY */}
      {tab === 'academy' && (
        <div className="grid md:grid-cols-2 gap-5">
          {(hub?.programs || []).map((pr: any) => {
            const completedMods: number[] = pr.user_completed_modules || [];
            const modules: string[] = pr.modules_json || [];
            return (
              <div
                key={pr.id}
                className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-col justify-between studio-surface"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-violet-500/15 text-violet-300 border border-violet-500/25">
                      {pr.category}
                    </span>
                    <span className="text-xs text-slate-400 inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {pr.duration_minutes} mins · {pr.enrolled_count} enrolled
                    </span>
                  </div>

                  <h3 className="text-lg font-bold mb-1">{pr.title}</h3>
                  <div className="text-xs text-rose-400 font-semibold mb-2">
                    Instructor: {pr.instructor_name} ({pr.instructor_role})
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed mb-4">{pr.summary}</p>

                  {/* Interactive Module Checklist */}
                  <div className="space-y-2 p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 studio-surface-muted">
                    <div className="flex justify-between text-[11px] font-bold text-slate-300 mb-1">
                      <span>Interactive Modules (Click to complete)</span>
                      <span className="text-emerald-400">{pr.user_progress_pct || 0}% Complete</span>
                    </div>
                    {modules.map((modTitle, mIdx) => {
                      const done = completedMods.includes(mIdx);
                      return (
                        <button
                          key={mIdx}
                          type="button"
                          onClick={() => toggleModule(pr.id, mIdx)}
                          className={`w-full text-left p-2 rounded-lg text-xs flex items-center gap-2 transition ${
                            done
                              ? 'bg-emerald-500/15 text-emerald-300 font-semibold'
                              : 'hover:bg-slate-900 text-slate-300'
                          }`}
                        >
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${done ? 'text-emerald-400' : 'text-slate-600'}`}
                          />
                          <span>{modTitle}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: PHYSICAL & VIRTUAL CONFERENCES, WORKSHOPS & MASTERCLASSES */}
      {tab === 'events' && (
        <div className="grid md:grid-cols-2 gap-5">
          {(hub?.events || []).map((ev: any) => (
            <div
              key={ev.id}
              className={`p-6 rounded-2xl border flex flex-col justify-between studio-surface ${
                ev.is_featured ? 'border-rose-500/40 bg-[#11131C]' : 'border-slate-800 bg-[#11131C]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-300">
                    {ev.event_type.replace(/_/g, ' ')}
                  </span>
                  <span className="text-xs text-slate-400">
                    {new Date(ev.starts_at).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>

                <h3 className="text-lg font-bold mb-1.5">{ev.title}</h3>
                <div className="text-xs text-slate-300 flex items-center gap-1.5 mb-2">
                  <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{ev.location_or_link} ({ev.city})</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed mb-4">{ev.description}</p>
              </div>

              <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-3">
                <div className="text-xs text-slate-400">
                  Host: <strong className="text-slate-200">{ev.host_name}</strong> ·{' '}
                  <span className="text-emerald-400 font-bold">{ev.rsvp_count}/{ev.capacity} RSVPs</span>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleRsvp(ev.id, 'GOING')}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${
                      ev.user_rsvp_status === 'GOING'
                        ? 'bg-emerald-600 text-white keep-white'
                        : 'border border-slate-700 hover:border-emerald-500 text-slate-200'
                    }`}
                  >
                    {ev.user_rsvp_status === 'GOING' ? '✓ Going' : 'RSVP Going'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: MENTORSHIP & CREATOR COLLABORATIONS */}
      {tab === 'collabs' && (
        <div className="space-y-5">
          <div className="flex justify-between items-center">
            <p className="text-xs text-slate-400">
              Offer mentorship, request script/editing guidance, pitch dual-channel episodes, or organize local weekend camera crew swaps.
            </p>
            <button
              onClick={() => setNewCollabOpen(!newCollabOpen)}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4" /> Post Opportunity
            </button>
          </div>

          {newCollabOpen && (
            <form
              onSubmit={handleCreateCollab}
              className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface"
            >
              <div className="grid sm:grid-cols-3 gap-3">
                <select
                  value={collabType}
                  onChange={(e) => setCollabType(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  <option value="COLLAB_REQUEST">Channel Collaboration</option>
                  <option value="MENTORSHIP_OFFER">Mentorship Offer</option>
                  <option value="MENTORSHIP_REQUEST">Looking for Mentor</option>
                  <option value="CREW_SWAP">Local Filming / Crew Swap</option>
                </select>
                <select
                  value={collabNiche}
                  onChange={(e) => setCollabNiche(Number(e.target.value))}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  {niches.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={collabLoc}
                  onChange={(e) => setCollabLoc(e.target.value)}
                  placeholder="City or Remote"
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
              </div>
              <input
                type="text"
                required
                value={collabTitle}
                onChange={(e) => setCollabTitle(e.target.value)}
                placeholder="Opportunity headline…"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              />
              <textarea
                rows={2}
                required
                value={collabDesc}
                onChange={(e) => setCollabDesc(e.target.value)}
                placeholder="Describe the collaboration concept or mentorship format…"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              />
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-600 text-white keep-white text-xs font-bold"
              >
                Publish Listing
              </button>
            </form>
          )}

          <div className="grid md:grid-cols-2 gap-4">
            {(hub?.collaborations || []).map((col: any) => (
              <div
                key={col.id}
                className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-col justify-between studio-surface"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-cyan-500/15 text-cyan-300">
                      {col.collab_type.replace(/_/g, ' ')}
                    </span>
                    <RankBadge rank={col.creator_rank} />
                  </div>
                  <h3 className="font-bold text-base mb-1">{col.title}</h3>
                  <div className="text-xs text-slate-400 mb-2">
                    by <strong className="text-slate-200">{col.creator_name}</strong> · {col.niche_name || 'All Niches'} · {col.location}
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{col.description}</p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">
                      {col.spots_available} spots · {col.responses_count} interested
                    </span>
                    <button
                      onClick={() => setPitchCollabId(pitchCollabId === col.id ? null : col.id)}
                      className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-600 text-white keep-white text-xs font-bold transition"
                    >
                      {col.has_responded ? 'Update Pitch' : 'Connect / Pitch'}
                    </button>
                  </div>

                  {pitchCollabId === col.id && (
                    <form onSubmit={(e) => handleSendPitch(e, col.id)} className="mt-3 flex gap-2">
                      <input
                        type="text"
                        required
                        value={pitchMessage}
                        onChange={(e) => setPitchMessage(e.target.value)}
                        placeholder="Introduce your channel & how you'd love to collaborate…"
                        className="flex-1 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white keep-white text-xs font-bold"
                      >
                        Send
                      </button>
                    </form>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: CREATIVE CHALLENGES */}
      {tab === 'challenges' && (
        <div className="space-y-5">
          {(hub?.challenges || []).map((ch: any) => (
            <div
              key={ch.id}
              className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300">
                    {ch.status} · {ch.challenge_type}
                  </span>
                  <h3 className="text-xl font-black mt-1">{ch.title}</h3>
                  <p className="text-xs text-slate-400 mt-1">{ch.description}</p>
                  <div className="text-xs text-emerald-400 font-semibold mt-1.5">
                    Reward: {ch.reward_description}
                  </div>
                </div>
                <button
                  onClick={() => setEntryChallengeId(entryChallengeId === ch.id ? null : ch.id)}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-bold shrink-0"
                >
                  Submit Challenge Entry ({ch.entries_count} entries)
                </button>
              </div>

              {entryChallengeId === ch.id && (
                <form
                  onSubmit={(e) => handleSubmitChallenge(e, ch.id)}
                  className="p-4 rounded-xl bg-slate-950 border border-slate-800 grid sm:grid-cols-3 gap-3 studio-surface-muted"
                >
                  <input
                    type="url"
                    required
                    value={entryUrl}
                    onChange={(e) => setEntryUrl(e.target.value)}
                    placeholder="https://youtube.com/watch?v=..."
                    className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={entryNote}
                    onChange={(e) => setEntryNote(e.target.value)}
                    placeholder="What technique or improvement did you test?"
                    className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white keep-white text-xs font-bold"
                  >
                    Publish Entry
                  </button>
                </form>
              )}

              {(ch.entries || []).length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <div className="text-xs font-bold text-slate-300">Submitted Community Entries:</div>
                  {(ch.entries || []).map((en: any) => (
                    <div
                      key={en.id}
                      className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3 text-xs studio-surface-muted"
                    >
                      <div>
                        <div className="font-bold flex items-center gap-2">
                          <span>{en.display_name}</span>
                          <RankBadge rank={en.rank} />
                          <a
                            href={en.video_or_asset_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-rose-400 inline-flex items-center gap-0.5"
                          >
                            Watch <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                        <p className="text-slate-400 mt-0.5">{en.submission_note}</p>
                      </div>
                      <button
                        onClick={() => handleVoteEntry(en.id)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-amber-500/20 text-amber-300 font-bold inline-flex items-center gap-1 shrink-0"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" /> {en.votes_count}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* TAB 5: COMMUNITY DISCUSSIONS & TOWN HALLS */}
      {tab === 'discussions' && (
        <div className="space-y-5">
          {/* Town Hall Banner */}
          {(hub?.townHalls || []).slice(0, 1).map((th: any) => (
            <div
              key={th.id}
              className="p-5 rounded-2xl border border-amber-500/30 bg-amber-500/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="text-[11px] font-bold uppercase text-amber-400">
                  Latest Cohort Town Hall Bulletin
                </div>
                <div className="font-bold text-sm mt-0.5">{th.title}</div>
                <p className="text-xs text-slate-400 mt-1">{th.summary}</p>
              </div>
              <span className="text-xs font-mono text-amber-300 shrink-0">
                Defaulters Reviewed: {th.defaulter_count}
              </span>
            </div>
          ))}

          <div className="flex justify-between items-center">
            <span className="text-xs text-slate-400">
              Share production tips, celebrate subscriber wins, and ask peers for feedback.
            </span>
            <button
              onClick={() => setNewThreadOpen(!newThreadOpen)}
              className="px-4 py-2 rounded-xl bg-rose-600 text-white keep-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Start Discussion
            </button>
          </div>

          {newThreadOpen && (
            <form
              onSubmit={handleCreateThread}
              className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface"
            >
              <div className="grid sm:grid-cols-3 gap-3">
                <select
                  value={threadCategory}
                  onChange={(e) => setThreadCategory(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  <option>Growth Wins</option>
                  <option>Feedback & Critique</option>
                  <option>Gear & Production</option>
                  <option>Algorithm & Packaging</option>
                  <option>General</option>
                </select>
                <input
                  type="text"
                  required
                  value={threadTitle}
                  onChange={(e) => setThreadTitle(e.target.value)}
                  placeholder="Discussion title…"
                  className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>
              <textarea
                rows={3}
                required
                value={threadBody}
                onChange={(e) => setThreadBody(e.target.value)}
                placeholder="Share your insight or question with the GEN V community…"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              />
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-600 text-white keep-white text-xs font-bold"
              >
                Post Thread
              </button>
            </form>
          )}

          <div className="space-y-4">
            {(hub?.threads || []).map((th: any) => (
              <div
                key={th.id}
                className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {th.is_pinned && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/20 text-rose-300">
                        PINNED
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-800 text-slate-300">
                      {th.category}
                    </span>
                    <span className="text-xs font-bold">{th.author_name}</span>
                    <RankBadge rank={th.author_rank} />
                  </div>
                  <button
                    onClick={() => handleLikeThread(th.id)}
                    className="px-2.5 py-1 rounded-lg border border-slate-800 hover:border-rose-500/50 text-xs font-bold inline-flex items-center gap-1 text-slate-300"
                  >
                    <ThumbsUp className="w-3.5 h-3.5 text-rose-400" /> {th.likes_count}
                  </button>
                </div>

                <h3 className="font-bold text-base">{th.title}</h3>
                <p className="text-xs text-slate-300 leading-relaxed">{th.body}</p>

                {/* Replies */}
                <div className="pt-3 border-t border-slate-800/70 space-y-2">
                  {(th.replies || []).map((rp: any) => (
                    <div
                      key={rp.id}
                      className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs studio-surface-muted"
                    >
                      <div className="flex items-center gap-1.5 font-bold mb-0.5">
                        <span>{rp.author_name}</span>
                        <RankBadge rank={rp.author_rank} />
                      </div>
                      <p className="text-slate-300">{rp.body}</p>
                    </div>
                  ))}

                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={replyTextByThread[th.id] || ''}
                      onChange={(e) =>
                        setReplyTextByThread((prev) => ({ ...prev, [th.id]: e.target.value }))
                      }
                      onKeyDown={(e) => e.key === 'Enter' && handleReply(th.id)}
                      placeholder="Write a helpful reply…"
                      className="flex-1 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleReply(th.id)}
                      className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-600 text-white keep-white text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Send className="w-3 h-3" /> Reply
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
