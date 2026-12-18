import React, { useEffect, useState } from 'react';
import { ArrowLeft, AlertCircle } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';

interface TermsRule {
  id: number;
  version: string;
  section_code: string;
  title: string;
  body: string;
  published_at: string;
}

interface TermsResponse {
  rules: TermsRule[];
  version: string;
  lastUpdated: string | null;
}

interface TermsOfServiceProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export function TermsOfServiceView({ theme, onToggleTheme }: TermsOfServiceProps) {
  const [data, setData] = useState<TermsResponse | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/public/terms')
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load Terms');
        return res.json();
      })
      .then((json) => {
        if (!cancelled) {
          setData(json as TermsResponse);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#090A0F] text-slate-100 antialiased">
      {/* Header */}
      <header className="sticky top-0 z-40 h-16 border-b border-slate-900 bg-[#0D0F17]/95 backdrop-blur-xl px-4 sm:px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              window.history.pushState({}, '', '/');
              window.location.reload();
            }}
            className="p-2 rounded-lg border border-slate-800 text-slate-400 hover:text-white transition"
            title="Back to GEN V"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <BrandLogo size="sm" />
          <span className="px-2.5 py-0.5 rounded-full bg-slate-800/60 border border-slate-700 text-slate-400 text-[11px] font-medium">
            Terms of Service
          </span>
        </div>
        <button
          onClick={onToggleTheme}
          className="p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white"
          title="Toggle theme"
        >
          {theme === 'dark' ? (
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
              <circle cx="12" cy="12" r="4" />
              <path strokeLinecap="round" d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
          ) : (
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
            </svg>
          )}
        </button>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
        {/* Intro card */}
        <div className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface mb-8">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold">Terms of Service</h1>
            <p className="text-sm text-slate-400 mt-2">
              Gen V — Creator Community & Growth Operating System
            </p>
            {data?.lastUpdated && (
              <p className="text-xs text-slate-500 mt-1">
                Last updated:{' '}
                {new Date(data.lastUpdated).toLocaleDateString(undefined, {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })}
              </p>
            )}
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">
            Welcome to GEN V. By joining the GEN V community or using the platform, you agree to the
            terms and rules below. These terms govern your participation in the GEN V creator
            community and growth system, and they are the same rules presented to members in the
            GEN V Community Rules inside the dashboard. Please read them carefully before joining.
          </p>
        </div>

        {loading ? (
          <div className="p-8 rounded-2xl border border-slate-800 bg-[#11131C] text-center text-sm text-slate-400 studio-surface">
            Loading Terms of Service…
          </div>
        ) : error || !data ? (
          <div className="p-8 rounded-2xl border border-rose-500/30 bg-rose-500/5 text-center space-y-4 studio-surface">
            <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
            <p className="text-sm text-slate-300">
              We're temporarily unable to load the Terms of Service. Please try refreshing the page,
              or contact us at{' '}
              <a href="mailto:hello@joingenv.com" className="text-sky-400 hover:underline">
                hello@joingenv.com
              </a>{' '}
              for a copy.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-medium"
            >
              Try again
            </button>
          </div>
        ) : (
          <>
            {data.rules.map((rule) => (
              <RuleSection key={rule.id} rule={rule} />
            ))}

            {/* Acceptance & acknowledgment */}
            <section className="mt-10 space-y-3">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <span className="text-rose-500 font-mono text-sm">14.</span>
                Acknowledgment and Acceptance
              </h2>
              <div className="text-sm text-slate-300 leading-relaxed space-y-2.5">
                <p>
                  By creating a GEN V account, joining the community, or continuing to use the
                  platform, you confirm that you have read, understood, and agree to comply with
                  the rules above. You agree that these rules are enforced as part of your
                  participation in GEN V.
                </p>
                <p>
                  GEN V reserves the right to enforce these rules, including the accountability
                  actions described within them, where a member does not comply. If you have
                  questions about these terms, contact us at{' '}
                  <a href="mailto:hello@joingenv.com" className="text-sky-400 hover:underline">
                    hello@joingenv.com
                  </a>
                  .
                </p>
              </div>
            </section>
          </>
        )}

        {/* Back to home */}
        <div className="mt-12 pt-6 border-t border-slate-800 text-center">
          <a
            href="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-sm font-bold transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to GEN V
          </a>
        </div>
      </main>
    </div>
  );
}

function RuleSection({ rule }: { rule: TermsRule }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold flex items-start gap-2">
        <span className="text-rose-500 font-mono text-sm shrink-0">
          {rule.section_code.replace('RULE-', '')}.
        </span>
        <span>{rule.title}</span>
      </h2>
      <div className="text-sm text-slate-300 leading-relaxed pl-7">{rule.body}</div>
    </section>
  );
}
