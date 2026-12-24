import React from 'react';
import { cn } from '@/lib/utils';

const toneMap = {
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  amber: 'bg-amber-50 text-amber-700 border-amber-200',
  rose: 'bg-rose-50 text-rose-700 border-rose-200',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
};

const dotMap = {
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  indigo: 'bg-indigo-500',
  slate: 'bg-slate-400',
};

export function Badge({ tone = 'slate', dot = false, className, children }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap w-fit',
        toneMap[tone] || toneMap.slate,
        className
      )}
    >
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', dotMap[tone] || dotMap.slate)} />}
      {children}
    </span>
  );
}

const statusToneMap = {
  Active: 'emerald',
  Approved: 'emerald',
  Completed: 'emerald',
  Paid: 'emerald',
  'Partially Paid': 'amber',
  Regular: 'emerald',
  Open: 'indigo',
  Issued: 'indigo',
  'In Progress': 'indigo',
  Draft: 'amber',
  Pending: 'amber',
  'On Hold': 'amber',
  Contract: 'slate',
  'Correction Required': 'amber',
  Inactive: 'slate',
  Rejected: 'rose',
  Cancelled: 'slate',
  Closed: 'slate',
  Planned: 'slate',
  Available: 'emerald',
  Assigned: 'indigo',
  'Under Maintenance': 'amber',
  Damaged: 'rose',
  Lost: 'rose',
  Retired: 'slate',
  'Low Stock': 'rose',
  'In Stock': 'emerald',
  Inward: 'emerald',
  'Inter-Site Transfer': 'indigo',
  'Work Consumption': 'slate',
  Adjustment: 'slate',
  'Return to Store': 'indigo',
  'Return to Client': 'indigo',
  Submitted: 'indigo',
  Resubmitted: 'indigo',
  'Day Verified': 'emerald',
  Overdue: 'rose',
};

/** Settled statuses read as a dot and a word. Only those that need someone get a filled pill. */
export function StatusBadge({ status, className }) {
  const tone = statusToneMap[status] || 'slate';
  if (tone !== 'amber' && tone !== 'rose') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-2 text-[13px] font-medium whitespace-nowrap w-fit',
          tone === 'slate' ? 'text-slate-500' : 'text-slate-700',
          className
        )}
      >
        <span className={cn('h-2 w-2 rounded-full', dotMap[tone])} />
        {status || 'Unknown'}
      </span>
    );
  }
  return (
    <Badge tone={tone} dot className={className}>
      {status || 'Unknown'}
    </Badge>
  );
}
