import React, { useId } from 'react';
import { cn } from '@/lib/utils';

export function FormField({ label, required, error, hint, className, children }) {
  const id = useId();
  // Tie the label to the control when the field wraps a single input
  const only = React.Children.count(children) === 1 && React.isValidElement(children) ? children : null;
  const canLink = only && [Input, Select, Textarea].includes(only.type);
  const controlId = canLink ? only.props.id || id : undefined;

  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label htmlFor={controlId} className="block text-[13px] font-semibold text-slate-700">
          {label}
          {required && <span className="text-rose-600 ml-0.5">*</span>}
        </label>
      )}
      {canLink ? React.cloneElement(only, { id: controlId, 'aria-invalid': error ? true : undefined }) : children}
      {hint && !error && <p className="text-xs text-slate-500">{hint}</p>}
      {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}
    </div>
  );
}

export function Input({ className, mono = false, ...props }) {
  return <input className={cn('field h-10 px-3', mono && 'font-mono-num', className)} {...props} />;
}

export function Select({ className, children, ...props }) {
  return (
    <select className={cn('field h-10 pl-3 pr-8 cursor-pointer', className)} {...props}>
      {children}
    </select>
  );
}

export function Textarea({ className, rows = 3, ...props }) {
  return <textarea rows={rows} className={cn('field px-3 py-2.5', className)} {...props} />;
}
