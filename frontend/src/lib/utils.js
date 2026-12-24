import { clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Our own font helpers combine; without this the merge keeps only the last one
const twMerge = extendTailwindMerge({
  extend: { classGroups: { 'wf-font-width': ['font-wide'], 'wf-font-figures': ['font-mono-num'] } },
});

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount, currency = 'INR') {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatINR(amount, decimals = 2) {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
}

export function formatCoords(lat, lng) {
  if (lat === null || lat === undefined || lng === null || lng === undefined) return '—';
  return `${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)}`;
}

/** YYYY-MM-DD in the user's own timezone. toISOString() is UTC, which is yesterday in India before 05:30. */
export function localDate(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Local date a number of days from today; negative goes back. */
export function localDateOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return localDate(d);
}

/** "9 to 18 Dec 2026", repeating the month and year only when they differ. */
export function formatPeriod(start, end) {
  const parse = (v) => (v ? new Date(`${String(v).slice(0, 10)}T00:00:00`) : null);
  const show = (d, opts) => d.toLocaleDateString('en-IN', opts);
  const full = { day: 'numeric', month: 'short', year: 'numeric' };
  const a = parse(start);
  const b = parse(end);
  if (!a && !b) return '—';
  if (!b) return `From ${show(a, full)}`;
  if (!a) return `Until ${show(b, full)}`;
  if (+a === +b) return show(a, full);
  const sameYear = a.getFullYear() === b.getFullYear();
  const sameMonth = sameYear && a.getMonth() === b.getMonth();
  const first = sameMonth ? { day: 'numeric' } : sameYear ? { day: 'numeric', month: 'short' } : full;
  return `${show(a, first)} to ${show(b, full)}`;
}
