import React from 'react';
import { cn } from '@/lib/utils';

const iconTones = {
  indigo: 'text-indigo-600',
  emerald: 'text-emerald-600',
  amber: 'text-amber-600',
  rose: 'text-rose-600',
  slate: 'text-slate-400',
};

const barTones = {
  indigo: 'bg-indigo-500',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  slate: 'bg-slate-500',
};

/** One panel of figures, divided by hairlines. Holds StatCards. */
export function StatGroup({ className, children }) {
  return (
    <div
      className={cn(
        'grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-200/80 shadow-card',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** A figure inside a StatGroup. Zeros are dimmed so the numbers that matter stand out. */
export function StatCard({
  label,
  value,
  subtext,
  icon: Icon,
  tone = 'indigo',
  progressPct,
  progressLabel,
  className,
}) {
  const pct = typeof progressPct === 'number' ? Math.max(0, Math.min(100, progressPct)) : null;
  const isZero = /^₹?0(\.0+)?$/.test(String(value ?? 0).replace(/\s/g, ''));

  return (
    <div className={cn('bg-white p-4 sm:p-5 flex flex-col', className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] font-medium text-slate-600 leading-snug">{label}</p>
        {Icon && (
          <Icon
            className={cn('h-4 w-4 shrink-0 mt-0.5', isZero ? 'text-slate-400' : iconTones[tone] || iconTones.indigo)}
          />
        )}
      </div>
      <p
        className={cn(
          'mt-2.5 text-xl sm:text-2xl xl:text-[1.75rem] leading-none break-words font-bold font-wide font-mono-num',
          isZero ? 'text-slate-400' : 'text-slate-900',
        )}
      >
        {value}
      </p>
      {subtext && <p className="text-xs text-slate-500 mt-2">{subtext}</p>}

      {pct !== null && (
        <div className="mt-auto pt-3">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
            <span>{progressLabel || 'Progress'}</span>
            <span className="font-mono-num font-semibold text-slate-700">{Math.round(pct)}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div
              className={cn('h-full rounded-full animate-grow-x', barTones[tone] || barTones.indigo)}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
