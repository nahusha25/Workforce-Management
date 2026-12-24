import React from 'react';
import { Inbox } from 'lucide-react';
import { Button } from './Button';

export function EmptyState({
  icon,
  title = 'No records found',
  description = 'Get started by creating a new record.',
  actionLabel,
  onAction,
  action,
}) {
  const Icon = icon || Inbox;
  return (
    <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
      <div className="relative h-16 w-16 mb-5 flex items-center justify-center text-indigo-600">
        <span className="absolute inset-0 rounded-full border border-dashed border-indigo-300" />
        <span className="absolute inset-2 rounded-full bg-indigo-50" />
        <Icon className="relative h-6 w-6" />
      </div>
      <h4 className="text-base font-bold text-slate-900">{title}</h4>
      <p className="text-sm text-slate-500 mt-1.5 max-w-sm">{description}</p>
      {action && <div className="mt-5">{action}</div>}
      {actionLabel && onAction && (
        <Button onClick={onAction} className="mt-5">
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
