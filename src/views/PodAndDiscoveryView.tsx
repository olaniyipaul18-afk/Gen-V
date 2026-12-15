import React, { useEffect, useState } from 'react';
import {
  ExternalLink,
  Flag,
  MessageCircle,
  Search,
  ShieldCheck,
  Sliders,
  Users,
  Video,
} from 'lucide-react';
import { RankBadge, StatusBadge } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

interface PodDiscoveryProps {
  mode: 'pod' | 'discovery';
  niches: any[];
  currentUserId: string;
}

export function PodAndDiscoveryView({ mode, niches, currentUserId }: PodDiscoveryProps) {
  const [podData, setPodData] = useState<any>(null);
  const [creators, setCreators] = useState<any[]>([]);
  const [isDiscoveryLeaderView, setIsDiscoveryLeaderView] = useState(false);
  const [loading, setLoading] = useState(true);

  // Discovery filters (Part 9.1: All Creators | Pod Leaders | Admins)
  const [search, setSearch] = useState('');
  const [selectedNiche, setSelectedNiche] = useState('ALL');
  const [selectedRank, setSelectedRank] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState<'all' | 'pod_leaders' | 'admins'>('all');

  // Confidential report modal
  const [reportTarget, setReportTarget] = useState<any | null>(null);
  const [reportCategory, setReportCategory] = useState('SPAM');
  const [reportDesc, setReportDesc] = useState('');
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    if (mode === 'pod') {
      apiFetch('/pod/my')
        .then((res) => setPodData(res))
        .finally(() => setLoading(false));
    } else {
      const qs = new URLSearchParams({
        niche: selectedNiche,
        rank: selectedRank,
        filter: roleFilter,
        search,
      });
      apiFetch(`/discovery?${qs.toString()}`)
        .then((res) => {
          setCreators(res.creators || []);
          setIsDiscoveryLeaderView(Boolean(res.isViewerPodLeader));
        })
        .finally(() => setLoading(false));
    }
  }, [mode, selectedNiche, selectedRank, roleFilter, search]);

  async function handleSubmitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!reportTarget) return;
    try {
      const res = await apiFetch('/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetUserId: reportTarget.user_id,
          category: reportCategory,
          description: reportDesc,
        }),
      });
      setReportFeedback(res.message);
      setReportTarget(null);
      setReportDesc('');
    } catch (err: any) {
      setReportFeedback(err.message);
    }
  }

  if (mode === 'pod') {
    if (loading) {
      return <div className="p-10 text-center text-sm text-slate-400">Loading your Pod…</div>;
    }
    const pod = podData?.pod;
    const members: any[] = podData?.members || [];
    const isLeader = Boolean(podData?.isViewerPodLeader);
    const podSummary = podData?.podSummary;

    if (!pod) {
      return (
        <div className="p-8 rounded-2xl border border-slate-800 bg-[#11131C] text-center text-sm text-slate-400 studio-surface">
          Assigning your Pod… Refresh in a moment.
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <div
          className={`p-5 sm:p-6 rounded-2xl border studio-surface ${
            isLeader
              ? 'border-cyan-500/40 bg-gradient-to-br from-cyan-950/30 via-[#11131C] to-[#11131C]'
              : 'border-slate-800 bg-[#11131C]'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span className="text-xs font-semibold text-cyan-400">
                  Pod: Pod {String(pod.pod_number).padStart(2, '0')}
                </span>
                {isLeader && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-cyan-300 text-[11px] font-medium">
                    <ShieldCheck className="w-3 h-3" /> Pod Leader View
                  </span>
                )}
                <span className="text-[11px] text-slate-400">
                  · Rotates automatically every 90 days
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">{pod.name}</h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl">{pod.description}</p>
              <div className="flex flex-wrap items-center gap-3 mt-3 text-xs text-slate-400">
                <span>
                  Pod Leader:{' '}
                  <strong className="text-slate-200">{pod.leader_display_name || 'Assigned'}</strong>
                </span>
                <span>·</span>
                <span>
                  Capacity:{' '}
                  <strong className="text-slate-200">
                    {members.length} / {Math.min(40, Number(pod.capacity || 40))}
                  </strong>
                </span>
              </div>
            </div>

            {pod.whatsapp_link && (
              <a
                href={pod.whatsapp_link}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-medium inline-flex items-center gap-2 shrink-0 transition"
              >
                <MessageCircle className="w-4 h-4" /> Open Pod WhatsApp Group
              </a>
            )}
          </div>

          {isLeader && podSummary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-5 border-t border-cyan-500/20">
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 studio-surface-muted">
                <div className="text-[11px] text-slate-400">Active Members</div>
                <div className="text-lg font-semibold text-emerald-400">{podSummary.activeCount}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 studio-surface-muted">
                <div className="text-[11px] text-slate-400">Warning Status</div>
                <div className="text-lg font-semibold text-amber-400">{podSummary.warningCount}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 studio-surface-muted">
                <div className="text-[11px] text-slate-400">Paused Accounts</div>
                <div className="text-lg font-semibold text-rose-400">{podSummary.pausedCount}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 studio-surface-muted">
                <div className="text-[11px] text-slate-400">Avg Weekly Actions</div>
                <div className="text-lg font-semibold text-cyan-400">{podSummary.avgWeeklyPct}%</div>
              </div>
            </div>
          )}
        </div>

        {/* Pod Members Roster (40 members/Pod) */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {members.map((m) => (
            <div
              key={m.user_id}
              className={`p-4 rounded-2xl border flex flex-col justify-between studio-surface ${
                isLeader && m.member_status === 'PAUSED'
                  ? 'border-rose-500/35 bg-rose-500/5'
                  : isLeader
                  ? 'border-cyan-500/20 bg-[#11131C]'
                  : 'border-slate-800 bg-[#11131C]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {m.role_in_pod === 'POD_LEADER' && (
                      <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 text-[10px] font-medium">
                        Pod Leader
                      </span>
                    )}
                    <RankBadge rank={m.current_rank} />
                    {isLeader && <StatusBadge status={m.member_status} />}
                  </div>
                  <span className="text-xs text-slate-400 inline-flex items-center gap-1">
                    <Video className="w-3.5 h-3.5 text-sky-400" /> {m.videos_count || 0}
                  </span>
                </div>

                <h3 className="font-semibold text-sm text-slate-100">{m.display_name}</h3>
                <div className="text-xs text-slate-400">
                  {m.niche_name || 'Creator'} · {m.city}
                </div>

                {isLeader && (
                  <div className="mt-3 p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 studio-surface-muted">
                    <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                      <span>Weekly progress</span>
                      <span className="text-slate-200 font-medium">
                        {m.weekly_actions_done || 0}/{m.weekly_actions_target || 21} (
                        {Math.round(m.weekly_completion_pct || 0)}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-cyan-400"
                        style={{
                          width: `${Math.min(100, Math.round(m.weekly_completion_pct || 0))}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {isLeader && m.member_status === 'PAUSED' && m.whatsappOutreachUrl && (
                  <div className="mt-3">
                    <a
                      href={m.whatsappOutreachUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> Message on WhatsApp
                    </a>
                  </div>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
                <a
                  href={m.channel_url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-rose-400 hover:underline inline-flex items-center gap-1"
                >
                  {m.channel_handle || 'Channel'} <ExternalLink className="w-3 h-3" />
                </a>
                <span className="text-slate-400">
                  {(m.subscribers_count || 0).toLocaleString()} subs
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // DISCOVERY DIRECTORY MODE (Part 9: All Creators | Pod Leaders | Admins + Pod: Pod XX on every card!)
  return (
    <div className="space-y-6">
      <div
        className={`p-5 sm:p-6 rounded-2xl border space-y-4 studio-surface ${
          isDiscoveryLeaderView
            ? 'border-cyan-500/40 bg-gradient-to-br from-cyan-950/25 via-[#11131C] to-[#11131C]'
            : 'border-slate-800 bg-[#11131C]'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Creator Discovery</h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Explore creators, Pod Leaders, and Admins across GEN V Pods.
            </p>
          </div>

          {/* 3 Mandatory Filter Tabs: All Creators | Pod Leaders | Admins */}
          <div className="inline-flex p-1 rounded-xl bg-slate-950 border border-slate-800 text-xs font-semibold studio-surface-muted self-start">
            <button
              type="button"
              onClick={() => setRoleFilter('all')}
              className={`px-3 py-1.5 rounded-lg transition ${
                roleFilter === 'all'
                  ? 'bg-rose-600 text-white keep-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All Creators
            </button>
            <button
              type="button"
              onClick={() => setRoleFilter('pod_leaders')}
              className={`px-3 py-1.5 rounded-lg transition ${
                roleFilter === 'pod_leaders'
                  ? 'bg-rose-600 text-white keep-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Pod Leaders
            </button>
            <button
              type="button"
              onClick={() => setRoleFilter('admins')}
              className={`px-3 py-1.5 rounded-lg transition ${
                roleFilter === 'admins'
                  ? 'bg-rose-600 text-white keep-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Admins
            </button>
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, channel, city, or Pod…"
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            />
          </div>

          <select
            value={selectedNiche}
            onChange={(e) => setSelectedNiche(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
          >
            <option value="ALL">All Niches ({niches.length})</option>
            {niches.map((n) => (
              <option key={n.id} value={n.slug}>
                {n.name}
              </option>
            ))}
          </select>

          <select
            value={selectedRank}
            onChange={(e) => setSelectedRank(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
          >
            <option value="ALL">All Ranks</option>
            {['Seed', 'Spark', 'Riser', 'Builder', 'Trailblazer', 'Icon'].map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
      </div>

      {reportFeedback && (
        <div className="p-3.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs text-emerald-300">
          {reportFeedback}
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center text-sm text-slate-400">Searching creators…</div>
      ) : creators.length === 0 ? (
        <div className="p-8 rounded-2xl border border-slate-800 bg-[#11131C] text-center text-sm text-slate-400 studio-surface">
          No matching creators found for the selected filter.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {creators.map((c) => {
            const podDisplay =
              c.pod_label ||
              (c.pod_number ? `Pod ${String(c.pod_number).padStart(2, '0')}` : 'Pod 01');

            return (
              <div
                key={c.user_id}
                className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-col justify-between studio-surface"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <RankBadge rank={c.current_rank} />
                      {c.is_pod_leader && (
                        <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[10px] font-semibold inline-flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" /> Pod Leader
                        </span>
                      )}
                      {c.is_admin && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-semibold inline-flex items-center gap-1">
                          <Sliders className="w-3 h-3" /> Admin
                        </span>
                      )}
                    </div>

                    {/* Mandatory Pod Label on Every Creator Card (Part 9.2) */}
                    <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-cyan-300 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0">
                      <Users className="w-3 h-3" /> Pod: {podDisplay}
                    </span>
                  </div>

                  <h3 className="font-semibold text-base text-slate-100">{c.display_name}</h3>
                  <div className="text-xs text-rose-400 font-medium">
                    {c.niche_name || 'Creator'} · {c.city}, {c.country}
                  </div>

                  {c.bio && (
                    <p className="text-xs text-slate-400 mt-2 line-clamp-2 leading-relaxed">
                      {c.bio}
                    </p>
                  )}

                  <div className="mt-3 pt-2.5 border-t border-slate-800/70 flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      Published Videos:{' '}
                      <strong className="text-slate-200">{c.videos_count || 0}</strong>
                    </span>
                    <span>
                      30d Uploads:{' '}
                      <strong className="text-slate-200">{c.videos_published_30d || 0}</strong>
                    </span>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
                  <a
                    href={c.channel_url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-slate-200 hover:text-rose-400 inline-flex items-center gap-1"
                  >
                    {c.channel_handle || 'View Channel'} <ExternalLink className="w-3 h-3" />
                  </a>

                  <div className="flex items-center gap-2">
                    <span className="text-slate-400">
                      {(c.subscribers_count || 0).toLocaleString()} subs
                    </span>
                    {c.user_id !== currentUserId && (
                      <button
                        onClick={() => setReportTarget(c)}
                        title="Report violation to Admins"
                        className="p-1 text-slate-500 hover:text-rose-400"
                      >
                        <Flag className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confidential Report Modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#11131C] p-6 studio-surface">
            <h3 className="text-base font-semibold mb-1">Report {reportTarget.display_name}</h3>
            <p className="text-xs text-slate-400 mb-4">
              Reports are confidential and reviewed by GEN V Admins within 72 hours.
            </p>
            <form onSubmit={handleSubmitReport} className="space-y-3">
              <select
                value={reportCategory}
                onChange={(e) => setReportCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              >
                <option value="SPAM">Spam or Misleading Activity</option>
                <option value="FAKE_ACTIVITY">Artificial / Policy-Violating Activity</option>
                <option value="HARASSMENT">Harassment or Misconduct</option>
                <option value="INAPPROPRIATE_CONTENT">Prohibited Channel Content</option>
                <option value="IP_VIOLATION">Copyright Violation</option>
              </select>
              <textarea
                rows={3}
                required
                value={reportDesc}
                onChange={(e) => setReportDesc(e.target.value)}
                placeholder="Provide clear details for the Admin team."
                className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-800 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-rose-600 text-white keep-white text-xs font-medium"
                >
                  Submit Report
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
