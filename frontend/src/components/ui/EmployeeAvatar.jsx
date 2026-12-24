import React from 'react';
import { cn } from '@/lib/utils';

const ROLE_TONES = {
  'Field Employee': 'bg-indigo-50 text-indigo-700 ring-indigo-200/80',
  Supervisor: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80',
  Director: 'bg-violet-50 text-violet-700 ring-violet-200/80',
  Administrator: 'bg-slate-100 text-slate-700 ring-slate-300/80',
};

const SIZE_CLASSES = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-9 w-9 text-xs',
  lg: 'h-11 w-11 text-sm',
};

function getInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function EmployeeAvatar({ name, role = 'Field Employee', size = 'sm', className }) {
  const tone = ROLE_TONES[role] || ROLE_TONES['Field Employee'];
  const sizeCls = SIZE_CLASSES[size] || SIZE_CLASSES.sm;

  return (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded-[35%] font-bold tracking-tight ring-1 ring-inset shrink-0 select-none',
        tone,
        sizeCls,
        className
      )}
      aria-hidden="true"
    >
      {getInitials(name)}
    </span>
  );
}
