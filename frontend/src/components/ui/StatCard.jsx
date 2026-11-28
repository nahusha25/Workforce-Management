import React from 'react';
import { Card } from './Card';
import { cn } from '@/lib/utils';

const iconTones = {
  indigo: 'bg-indigo-50 text-indigo-600 border-indigo-100',
  emerald: 'bg-emerald-50 text-emerald-600 border-emerald-100',
  amber: 'bg-amber-50 text-amber-600 border-amber-100',
  rose: 'bg-rose-50 text-rose-600 border-rose-100',
  slate: 'bg-slate-100 text-slate-600 border-slate-200',
};

const barTones = {
  indigo: 'bg-indigo-600',
  emerald: 'bg-emerald-600',
  amber: 'bg-amber-500',
  rose: 'bg-rose-600',
  slate: 'bg-slate-500',
};

export function StatCard({
  label,
  title,
  value,
  subtext,
  icon,
  tone = 'indigo',
  progressPct,
  progressLabel,
  className,
}) {
  const displayLabel = label || title;
  const clampedPct =
    typeof progressPct === 'number' ? Math.max(0, Math.min(100, progressPct)) : null;

  return (
    <Card
      className={cn(
        'p-4 sm:p-5 transition-all duration-200 hover:shadow-md hover:-translate-y-0.5 hover:border-slate-300/80',
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-slate-500 truncate">{displayLabel}</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 font-mono-num tabular-nums tracking-tight">
            {value}
          </p>
          {subtext && <p className="text-xs text-slate-500 mt-1 truncate">{subtext}</p>}
        </div>
        {icon && (
          <div
            className={cn(
              'h-10 w-10 rounded-xl border flex items-center justify-center shrink-0',
              iconTones[tone] || iconTones.indigo
            )}
          >
            {React.createElement(icon, { className: 'h-5 w-5' })}
          </div>
        )}
      </div>

      {clampedPct !== null && (
        <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>{progressLabel || 'Progress'}</span>
            <span className="font-mono-num tabular-nums font-semibold text-slate-700">
              {Math.round(clampedPct)}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className={cn('h-full rounded-full transition-all duration-300', barTones[tone] || barTones.indigo)}
              style={{ width: `${clampedPct}%` }}
            />
          </div>
        </div>
      )}
    </Card>
  );
}
