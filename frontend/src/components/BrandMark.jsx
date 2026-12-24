import React from 'react';
import { cn } from '@/lib/utils';

/** A worker inside a site boundary: the one thing this product checks all day. */
export function BrandMark({ className }) {
  return (
    <svg viewBox="0 0 40 40" className={cn('h-9 w-9 shrink-0', className)} aria-hidden="true">
      <rect width="40" height="40" rx="11" fill="#1F4BE8" />
      <circle cx="20" cy="20" r="12" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.75" />
      <path d="M20 8a12 12 0 0 1 12 12" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="20" cy="20" r="4.5" fill="#D6FF3F" />
    </svg>
  );
}
