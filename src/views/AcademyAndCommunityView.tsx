import React from 'react';
import { Calendar, GraduationCap, Clock } from 'lucide-react';

interface ComingSoonProps {
  section: 'academy' | 'events';
}

export function AcademyAndCommunityView({ section }: ComingSoonProps) {
  const isAcademy = section === 'academy';

  return (
    <div className="min-h-[60vh] flex items-center justify-center py-8">
      <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-[#11131C] p-8 sm:p-10 text-center studio-surface">
        <div className="w-12 h-12 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center mx-auto mb-5 studio-surface-muted">
          {isAcademy ? (
            <GraduationCap className="w-6 h-6 text-rose-400" />
          ) : (
            <Calendar className="w-6 h-6 text-emerald-400" />
          )}
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-[11px] font-medium text-slate-300 mb-4 studio-surface-muted">
          <Clock className="w-3.5 h-3.5 text-amber-400" /> Coming Soon
        </div>

        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight mb-2.5">
          {isAcademy ? 'Creator Academy' : 'Creator Events'}
        </h1>

        <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-md mx-auto">
          {isAcademy
            ? 'Structured training modules on video storytelling, audience retention, packaging, and channel monetization are currently in preparation and will open here soon.'
            : 'Live creator workshops, virtual sessions, and physical community gatherings are being scheduled and will be announced here soon.'}
        </p>
      </div>
    </div>
  );
}
