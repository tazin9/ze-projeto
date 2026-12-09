import type { ReactNode } from 'react';

interface KpiCardProps {
  label: string;
  value: string;
  hint?: string;
  icon: ReactNode;
  tone?: 'neutral' | 'emerald' | 'amber' | 'rose';
}

const TONE_MAP = {
  neutral:
    'bg-slate-100 text-slate-700 ring-slate-900/5 dark:bg-slate-800 dark:text-slate-300 dark:ring-white/10',
  emerald:
    'bg-emerald-50 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-400/20',
  amber:
    'bg-amber-50 text-amber-700 ring-amber-600/15 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-400/20',
  rose:
    'bg-rose-50 text-rose-700 ring-rose-600/15 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-400/20',
};

const SURFACE_ACCENT = {
  neutral: 'border-slate-200/90 dark:border-slate-800',
  emerald:
    'border-emerald-200/80 bg-gradient-to-br from-white to-emerald-50/40 dark:border-emerald-900/50 dark:from-slate-900 dark:to-emerald-950/20',
  amber: 'border-amber-200/70 dark:border-amber-900/40',
  rose: 'border-rose-200/70 dark:border-rose-900/40',
};

export function KpiCard({ label, value, hint, icon, tone = 'neutral' }: KpiCardProps) {
  return (
    <div
      className={`rounded-2xl border bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_rgba(15,23,42,0.03)] transition-colors dark:bg-slate-900 ${SURFACE_ACCENT[tone]}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
          <p className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-2xl dark:text-slate-50">
            {value}
          </p>
          {hint ? (
            <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">{hint}</p>
          ) : null}
        </div>
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${TONE_MAP[tone]}`}
        >
          {icon}
        </div>
      </div>
    </div>
  );
}
