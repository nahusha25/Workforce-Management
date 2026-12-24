import React from 'react';
import { cn } from '@/lib/utils';

/** Underlined tabs. items: [{ value, label, count }] */
export function Tabs({ items, value, onChange, label, className }) {
  return (
    <div role="group" aria-label={label} className={cn('flex gap-4 sm:gap-6 overflow-x-auto', className)}>
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.value)}
            className={cn(
              'flex items-center gap-2 h-12 border-b-2 text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer focus-visible:-outline-offset-2',
              active ? 'border-indigo-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-900',
            )}
          >
            {item.label}
            {item.count !== undefined && (
              <span
                className={cn(
                  'min-w-5 h-5 px-1.5 inline-flex items-center justify-center rounded-full text-[11px] font-bold font-mono-num',
                  active ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-500',
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
