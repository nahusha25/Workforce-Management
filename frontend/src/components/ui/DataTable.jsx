import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Search, X } from 'lucide-react';
import { Card } from './Card';
import { TableSkeleton } from './Skeleton';
import { EmptyState } from './EmptyState';
import { Button } from './Button';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 25;

function compare(a, b) {
  const emptyA = a === null || a === undefined || a === '';
  const emptyB = b === null || b === undefined || b === '';
  if (emptyA || emptyB) return emptyA - emptyB;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

export function DataTable({
  columns = [],
  data = [],
  loading = false,
  searchPlaceholder = 'Search records...',
  searchKeys = [],
  filters = [], // [{ label: 'All', value: 'all' }, ...]
  activeFilter = 'all',
  onFilterChange,
  emptyIcon,
  emptyTitle = 'No records found',
  emptyDescription = 'Try adjusting your search or create a new record.',
  emptyActionLabel,
  onEmptyAction,
  onRowClick,
  toolbarRight,
}) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState(null); // { key, dir: 1 | -1 }
  const [page, setPage] = useState(0);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = q
      ? data.filter((row) =>
          (searchKeys.length > 0 ? searchKeys : Object.keys(row)).some((k) =>
            String(row[k] ?? '').toLowerCase().includes(q)
          )
        )
      : data;
    if (!sort) return matched;
    return [...matched].sort((a, b) => compare(a[sort.key], b[sort.key]) * sort.dir);
  }, [data, search, searchKeys, sort]);

  useEffect(() => setPage(0), [search, sort, activeFilter]);

  // A column can be sorted when its key holds a plain value, not just rendered content
  const sortable = useMemo(
    () =>
      new Set(
        columns
          .filter((c) => data.some((r) => ['string', 'number'].includes(typeof r[c.key])))
          .map((c) => c.key)
      ),
    [columns, data]
  );

  const toggleSort = (key) =>
    setSort((s) => (s?.key !== key ? { key, dir: 1 } : s.dir === 1 ? { key, dir: -1 } : null));

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const visible = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  return (
    <Card className="overflow-hidden">
      <div className="px-4 sm:px-5 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
          <div className="relative w-full sm:w-80">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="field h-10 pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {filters.length > 0 && (
            <div className="flex max-w-full overflow-x-auto p-1 rounded-xl bg-slate-100">
              {filters.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  aria-pressed={activeFilter === f.value}
                  onClick={() => onFilterChange?.(f.value)}
                  className={cn(
                    'px-3 h-8 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer',
                    activeFilter === f.value
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-900'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {toolbarRight && <div className="flex items-center gap-2 shrink-0">{toolbarRight}</div>}
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={columns.length || 5} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={emptyIcon}
          title={emptyTitle}
          description={search ? `Nothing matches "${search}".` : emptyDescription}
          actionLabel={search ? undefined : emptyActionLabel}
          onAction={search ? undefined : onEmptyAction}
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50">
                {columns.map((col) => {
                  const label = col.header || col.label;
                  const active = sort?.key === col.key;
                  const SortIcon = !active ? ChevronsUpDown : sort.dir === 1 ? ArrowUp : ArrowDown;
                  return (
                    <th
                      key={col.key}
                      aria-sort={active ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
                      className={cn(
                        'px-4 sm:first:pl-5 sm:last:pr-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap',
                        col.align === 'right' && 'text-right',
                        col.className
                      )}
                    >
                      {label && sortable.has(col.key) ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(col.key)}
                          className={cn(
                            'group inline-flex items-center gap-1 cursor-pointer hover:text-slate-900',
                            active && 'text-indigo-600'
                          )}
                        >
                          {label}
                          <SortIcon className={cn('h-3 w-3', !active && 'opacity-40 group-hover:opacity-100')} />
                        </button>
                      ) : (
                        label
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {visible.map((row, idx) => (
                <tr
                  key={row.daily_work_log?.name || row.name || row.id || idx}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  tabIndex={onRowClick ? 0 : undefined}
                  onKeyDown={
                    onRowClick
                      ? (e) => e.key === 'Enter' && e.target === e.currentTarget && onRowClick(row)
                      : undefined
                  }
                  className={cn('transition-colors hover:bg-indigo-50/50', onRowClick && 'cursor-pointer')}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={cn(
                        'px-4 sm:first:pl-5 sm:last:pr-5 py-3.5 text-slate-700 align-middle',
                        col.align === 'right' && 'text-right',
                        col.cellClassName
                      )}
                    >
                      {col.render ? col.render(row) : (row[col.key] ?? '—')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && rows.length > 0 && (
        <div className="px-4 sm:px-5 py-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between gap-3 min-h-12">
          <span className="font-mono-num">
            {rows.length === data.length ? `${rows.length} ${rows.length === 1 ? 'record' : 'records'}` : `${rows.length} of ${data.length} records`}
          </span>
          {pageCount > 1 && (
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                icon={ChevronLeft}
                aria-label="Previous page"
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              />
              <span className="font-mono-num px-1">
                {current + 1} / {pageCount}
              </span>
              <Button
                variant="ghost"
                size="sm"
                icon={ChevronRight}
                aria-label="Next page"
                disabled={current >= pageCount - 1}
                onClick={() => setPage(current + 1)}
              />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
