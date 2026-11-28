import React, { useEffect, useState } from 'react';
import {
  Users,
  Search,
  ExternalLink,
  Flame,
  Flag,
  MessageCircle,
  Shield,
  Handshake,
} from 'lucide-react';
import { DemoBadge, RankBadge, StatusPill } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

export function PodAndDiscoveryView({
  niches,
  currentUserId,
}: {
  niches: any[];
  currentUserId: string;
}) {
  const [subTab, setSubTab] = useState<'pod' | 'discovery'>('pod');
  const [podData, setPodData] = useState<any>(null);
  const [creators, setCreators] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Discovery filters
  const [nicheFilter, setNicheFilter] = useState('ALL');
  const [rankFilter, setRankFilter] = useState('ALL');
  const [collabFilter, setCollabFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Report creator modal (MVP.pdf §15)
  const [reportTarget, setReportTarget] = useState<any>(null);
  const [reportCategory, setReportCategory] = useState('FAKE_ACTIVITY');
  const [reportDesc, setReportDesc] = useState('');
  const [reportEvidence, setReportEvidence] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    loadPod();
  }, []);

  useEffect(() => {
    if (subTab === 'discovery') {
      loadDiscovery();
    }
  }, [subTab, nicheFilter, rankFilter, collabFilter]);

  async function loadPod() {
    setLoading(true);
    try {
      const res = await apiFetch('/pod/my');
      setPodData(res);
    } finally {
      setLoading(false);
    }
  }

  async function loadDiscovery(customSearch?: string) {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        niche: nicheFilter,
        rank: rankFilter,
        filter: collabFilter,
        search: customSearch !== undefined ? customSearch : searchQuery,
      });
      const res = await apiFetch(`/discovery?${params.toString()}`);
      setCreators(res.creators || []);
    } finally {
      setLoading(false);
    }
  }

  async function handleReportSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reportTarget) return;
    try {
      const res = await apiFetch('/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetUserId: reportTarget.user_id,
          category: reportCategory,
          description: reportDesc,
          evidenceUrl: reportEvidence,
        }),
      });
      setNotice(res.message);
      setReportTarget(null);
      setReportDesc('');
      setReportEvidence('');
    } catch (err: any) {
      setNotice(err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
            Creator Pod & Tribe Discovery
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Who am I helping, and who is helping me? Connect with your 40-creator Pod and discover peers across all 46 niches.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-[#11131C] border border-slate-800 text-xs font-bold studio-surface">
          <button
            onClick={() => setSubTab('pod')}
            className={`px-4 py-2 rounded-lg transition ${
              subTab === 'pod' ? 'bg-rose-600 text-white keep-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            My Pod
          </button>
          <button
            onClick={() => setSubTab('discovery')}
            className={`px-4 py-2 rounded-lg transition ${
              subTab === 'discovery' ? 'bg-rose-600 text-white keep-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Tribe Discovery
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300 flex justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)}>✕</button>
        </div>
      )}

      {/* SUBTAB 1: MY POD */}
      {subTab === 'pod' && (
        <>
          {!podData?.pod ? (
            <div className="p-10 rounded-2xl border border-slate-800 bg-[#11131C] text-center text-sm text-slate-400 studio-surface">
              Your pod is being prepared.
            </div>
          ) : (
            <div className="space-y-5">
              {/* Pod Header Banner */}
              <div className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 studio-surface">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-400 mb-1">
                      <Users className="w-4 h-4" /> {podData.pod.cohort_cycle}
                    </div>
                    <h2 className="text-2xl font-black">{podData.pod.name}</h2>
                    <p className="text-xs text-slate-400 mt-1 max-w-2xl">{podData.pod.description}</p>
                    <div className="flex flex-wrap gap-2 mt-3">
                      {(podData.pod.focus_niches || []).map((fn: string) => (
                        <span
                          key={fn}
                          className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-900 border border-slate-700 text-slate-300"
                        >
                          {fn}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col items-start md:items-end gap-2 shrink-0">
                    <div className="text-xs text-slate-300">
                      Pod Leader: <strong>{podData.pod.leader_display_name || 'Assigned'}</strong>
                    </div>
                    <div className="text-xs text-slate-400">
                      Capacity: <strong>{podData.members.length} / {podData.pod.capacity} members</strong>
                    </div>
                    {podData.pod.whatsapp_link && (
                      <a
                        href={podData.pod.whatsapp_link}
                        target="_blank"
                        rel="noreferrer"
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-4 h-4" /> Join Pod WhatsApp Group ↗
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* Pod Roster Grid */}
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {(podData.members || []).map((m: any) => (
                  <div
                    key={m.user_id}
                    className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-col justify-between studio-surface"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-1.5">
                          {m.role_in_pod === 'POD_LEADER' && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                              POD LEADER
                            </span>
                          )}
                          <RankBadge rank={m.current_rank} />
                          {m.is_demo && <DemoBadge />}
                        </div>
                        <StatusPill status={m.member_status} />
                      </div>

                      <h3 className="font-bold text-base">{m.display_name}</h3>
                      <div className="text-xs text-slate-400">
                        {m.niche_name} · {m.city} · {Number(m.subscribers_count || 0).toLocaleString()} subs
                      </div>

                      {m.phone && (
                        <div className="mt-2 text-[11px] font-mono text-cyan-400 flex items-center gap-1">
                          <Shield className="w-3 h-3" /> Leader/Admin Contact: {m.phone}
                        </div>
                      )}

                      {/* Weekly Commitment Bar */}
                      <div className="mt-3 pt-3 border-t border-slate-800/70">
                        <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                          <span>Weekly Actions: {m.weekly_actions_done}/21</span>
                          <span className="text-amber-400 font-bold inline-flex items-center gap-0.5">
                            <Flame className="w-3 h-3" /> {m.current_streak}d
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 rounded-full"
                            style={{ width: `${Math.min(100, m.weekly_completion_pct || 0)}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-800/70 flex items-center justify-between">
                      <a
                        href={m.channel_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-semibold text-rose-400 hover:text-rose-300 inline-flex items-center gap-1"
                      >
                        {m.channel_handle || 'Channel'} <ExternalLink className="w-3 h-3" />
                      </a>
                      {m.user_id !== currentUserId && (
                        <button
                          onClick={() => setReportTarget(m)}
                          title="Confidentially report violation"
                          className="text-[11px] text-slate-500 hover:text-rose-400 inline-flex items-center gap-1"
                        >
                          <Flag className="w-3 h-3" /> Report
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* SUBTAB 2: CREATOR DISCOVERY DIRECTORY (MVP.pdf §13) */}
      {subTab === 'discovery' && (
        <div className="space-y-5">
          {/* Filter Bar */}
          <div className="p-4 rounded-2xl border border-slate-800 bg-[#11131C] grid sm:grid-cols-2 lg:grid-cols-5 gap-3 studio-surface">
            <div className="lg:col-span-2 flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadDiscovery()}
                placeholder="Search channel, creator, niche, or city…"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <button
                onClick={() => loadDiscovery()}
                className="px-3.5 py-2 rounded-xl bg-rose-600 text-white keep-white text-xs font-bold flex items-center gap-1"
              >
                <Search className="w-3.5 h-3.5" /> Find
              </button>
            </div>

            <select
              value={nicheFilter}
              onChange={(e) => setNicheFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            >
              <option value="ALL">All 46 Niches</option>
              {niches.map((n) => (
                <option key={n.id} value={n.slug}>
                  {n.name}
                </option>
              ))}
            </select>

            <select
              value={rankFilter}
              onChange={(e) => setRankFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            >
              <option value="ALL">All Milestone Ranks</option>
              {['Seed', 'Spark', 'Riser', 'Builder', 'Trailblazer', 'Icon'].map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <select
              value={collabFilter}
              onChange={(e) => setCollabFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            >
              <option value="ALL">All Creators</option>
              <option value="collab">Open to Collaborate</option>
              <option value="mentor">Available to Mentor</option>
            </select>
          </div>

          <div className="text-xs text-slate-400">
            Showing <strong>{creators.length}</strong> creators · Phone numbers are encrypted & hidden on public cards per GEN V Privacy Policy.
          </div>

          {loading ? (
            <div className="p-10 text-center text-xs text-slate-400">Loading directory…</div>
          ) : creators.length === 0 ? (
            <div className="p-10 rounded-2xl border border-slate-800 bg-[#11131C] text-center text-xs text-slate-400 studio-surface">
              No creators match those filters yet.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {creators.map((c) => (
                <div
                  key={c.user_id}
                  className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-col justify-between studio-surface"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <RankBadge rank={c.current_rank} />
                      <div className="flex items-center gap-1.5">
                        {c.open_to_mentor && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-300">
                            MENTOR
                          </span>
                        )}
                        {c.open_to_collab && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-violet-500/15 text-violet-300 inline-flex items-center gap-0.5">
                            <Handshake className="w-2.5 h-2.5" /> COLLAB
                          </span>
                        )}
                        {c.is_demo && <DemoBadge />}
                      </div>
                    </div>

                    <h3 className="font-bold text-base">{c.display_name}</h3>
                    <div className="text-xs text-rose-400 font-semibold">{c.channel_name}</div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      {c.niche_name} · {c.track_name || 'Creator'} · {c.city}, {c.country}
                    </div>
                    {c.bio && <p className="text-xs text-slate-400 mt-2 line-clamp-2">{c.bio}</p>}
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-200">
                      {Number(c.subscribers_count || 0).toLocaleString()} subs ·{' '}
                      <span className="text-amber-400">{c.current_streak}d streak</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <a
                        href={c.channel_url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-bold text-rose-400 hover:text-rose-300 inline-flex items-center gap-1"
                      >
                        Channel <ExternalLink className="w-3 h-3" />
                      </a>
                      {c.user_id !== currentUserId && (
                        <button
                          onClick={() => setReportTarget(c)}
                          title="Report creator"
                          className="text-slate-500 hover:text-rose-400"
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Confidential Member Report Modal (MVP.pdf §15) */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleReportSubmit}
            className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#11131C] p-6 space-y-4 studio-surface"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">Report Creator: {reportTarget.display_name}</h3>
              <button type="button" onClick={() => setReportTarget(null)} className="text-xs text-slate-400">✕</button>
            </div>
            <p className="text-xs text-slate-400">
              Your identity is visible strictly to Moderators/Admins and is <strong>never</strong> shared with the reported creator. Target response time: 72 hours.
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">Violation Category *</label>
              <select
                value={reportCategory}
                onChange={(e) => setReportCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              >
                <option value="FAKE_ACTIVITY">Fake Activity / Unsubscribing</option>
                <option value="SPAM">Spam</option>
                <option value="HARASSMENT">Harassment</option>
                <option value="INAPPROPRIATE_CONTENT">Inappropriate / Explicit Content</option>
                <option value="IP_VIOLATION">Intellectual Property Violation</option>
                <option value="RULE_VIOLATION">Community Rule Violation</option>
                <option value="SYSTEM_ABUSE">Abuse of the System</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Details *</label>
              <textarea
                rows={3}
                required
                value={reportDesc}
                onChange={(e) => setReportDesc(e.target.value)}
                placeholder="Provide clear context so Moderators can investigate fairly…"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Evidence URL (Optional)</label>
              <input
                type="text"
                value={reportEvidence}
                onChange={(e) => setReportEvidence(e.target.value)}
                placeholder="Link to video or screenshot…"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-bold"
            >
              Submit Confidential Report
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
