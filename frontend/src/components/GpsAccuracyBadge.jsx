import React from 'react';
import { Loader2, Radio } from 'lucide-react';
import { cn } from '@/lib/utils';

export function GpsAccuracyBadge({ accuracy, locating = false, className = '' }) {
  if (locating) {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border bg-indigo-50 text-indigo-700 border-indigo-200 whitespace-nowrap font-mono-num',
          className
        )}
      >
        <Loader2 className="h-3 w-3 animate-spin" />
        {accuracy != null ? `Locking GPS… (±${Math.round(accuracy)}m)` : 'Locking GPS…'}
      </span>
    );
  }

  if (accuracy == null) return null;

  const acc = Math.round(accuracy);
  let toneClasses = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  let label = `GPS Lock • ±${acc}m`;
  let title;

  if (acc > 80) {
    toneClasses = 'bg-rose-50 text-rose-700 border-rose-200';
    label = `Coarse / Wi-Fi • ±${acc}m`;
    title =
      'Desktop browsers and indoor areas often fall back to Wi-Fi triangulation; retry outdoors or drag the map pin.';
  } else if (acc > 20) {
    toneClasses = 'bg-amber-50 text-amber-700 border-amber-200';
    label = `Moderate • ±${acc}m`;
  }

  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap font-mono-num',
        toneClasses,
        className
      )}
    >
      <Radio className="h-3 w-3" />
      {label}
    </span>
  );
}
