import React from 'react';
import { Card } from './Card';
import { cn } from '@/lib/utils';

const iconTones = {
  indigo: 'bg-indigo-50 text-indigo-600',
  emerald: 'bg-emerald-50 text-emerald-600',
  amber: 'bg-amber-50 text-amber-600',
  rose: 'bg-rose-50 text-rose-600',
  slate: 'bg-slate-100 text-slate-600',
};

const barTones = {
  indigo: 'bg-indigo-500',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  slate: 'bg-slate-500',
};

export function StatCard({
  label,
  title,
  value,
  subtext,
  icon: Icon,
  tone = 'indigo',
  progressPct,
  progressLabel,
  className,
}) {
  const pct = typeof progressPct === 'number' ? Math.max(0, Math.min(100, progressPct)) : null;

  return (
    <Card className={cn('p-4 sm:p-5 flex flex-col transition-shadow duration-200 hover:shadow-lift', className)}>
      <div className="flex items-center gap-2.5">
        {Icon && (
          <span
            className={cn(
              'h-8 w-8 rounded-lg flex items-center justify-center shrink-0',
              iconTones[tone] || iconTones.indigo
            )}
          >
            <Icon className="h-4 w-4" />
          </span>
        )}
        <p className="text-[13px] font-medium text-slate-600 leading-tight">{label || title}</p>
      </div>
      <p className="mt-3 text-xl sm:text-2xl xl:text-[1.75rem] leading-none break-words font-bold font-wide text-slate-900 font-mono-num">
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
    </Card>
  );
}
