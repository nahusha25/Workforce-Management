import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Search, X } from 'lucide-react';
import { Card } from './Card';
import { TableSkeleton } from './Skeleton';
import { EmptyState } from './EmptyState';
import { Button } from './Button';
import { Select } from './FormField';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 25;

function compare(a, b) {
  const emptyA = a === null || a === undefined || a === '';
  const emptyB = b === null || b === undefined || b === '';
  if (emptyA || emptyB) return emptyA - emptyB;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

const BADGE_KEYS = ['status', 'current_status', 'override_status', 'log_status'];

/** The same row as a card, for phones: title and status on top, then labelled values, then actions. */
function RowCard({ row, columns, onRowClick }) {
  const cell = (col) => (col.render ? col.render(row) : row[col.key]);
  const title = columns.find((c) => c.mobile === 'title') || columns[0];
  const badge = columns.find((c) => BADGE_KEYS.includes(c.key));
  const actions = columns.find((c) => c.key === 'actions');
  const rest = columns.filter(
    (c) => ![title, badge, actions].includes(c) && c.mobile !== 'hide' && (c.render || row[c.key]),
  );

  return (
    <li
      onClick={onRowClick ? () => onRowClick(row) : undefined}
      tabIndex={onRowClick ? 0 : undefined}
      onKeyDown={onRowClick ? (e) => e.key === 'Enter' && e.target === e.currentTarget && onRowClick(row) : undefined}
      className={cn('px-4 py-4 text-sm text-slate-700', onRowClick && 'cursor-pointer active:bg-slate-50')}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">{cell(title)}</div>
        {badge && <div className="shrink-0 max-w-[50%]">{cell(badge)}</div>}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
        {rest.map((col) => (
          <div key={col.key} className="min-w-0 [&_.text-right]:text-left">
            <dt className="text-xs text-slate-500 mb-0.5">{col.header || col.label}</dt>
            <dd className="break-words">{cell(col)}</dd>
          </div>
        ))}
        {actions && (
          <div
            className={cn(
              '-my-1 flex items-end justify-end',
              (rest.length % 2 === 0 || actions.mobile === 'wide') && 'col-span-2',
            )}
          >
            {cell(actions)}
          </div>
        )}
      </dl>
    </li>
  );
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
  tabs, // a <Tabs> row shown above the search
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
            String(row[k] ?? '')
              .toLowerCase()
              .includes(q),
          ),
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
        columns.filter((c) => data.some((r) => ['string', 'number'].includes(typeof r[c.key]))).map((c) => c.key),
      ),
    [columns, data],
  );

  const toggleSort = (key) =>
    setSort((s) => (s?.key !== key ? { key, dir: 1 } : s.dir === 1 ? { key, dir: -1 } : null));

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const visible = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  // Nothing to search or filter yet
  const pristine = !loading && data.length === 0 && !search && activeFilter === 'all';
  const sortColumns = columns.filter((c) => (c.header || c.label) && sortable.has(c.key));

  return (
    <Card className="overflow-hidden">
      {tabs && <div className="px-4 sm:px-5 border-b border-slate-100">{tabs}</div>}
      {(!pristine || toolbarRight) && (
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {!pristine && (
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 flex-1 min-w-0">
              <div className="relative flex-1 min-w-0 sm:flex-none sm:w-80">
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

              {sortColumns.length > 0 && rows.length > 1 && (
                <Select
                  aria-label="Sort by"
                  className="md:hidden w-24 shrink-0"
                  value={sort ? `${sort.key}:${sort.dir}` : ''}
                  onChange={(e) => {
                    const [key, dir] = e.target.value.split(':');
                    setSort(key ? { key, dir: Number(dir) } : null);
                  }}
                >
                  <option value="">Sort</option>
                  {sortColumns.flatMap((c) => [
                    <option key={`${c.key}:1`} value={`${c.key}:1`}>{`${c.header || c.label}, low to high`}</option>,
                    <option key={`${c.key}:-1`} value={`${c.key}:-1`}>{`${c.header || c.label}, high to low`}</option>,
                  ])}
                </Select>
              )}

              {filters.length > 0 && (
                <div className="flex w-full sm:w-auto max-w-full overflow-x-auto p-1 rounded-xl bg-slate-100">
                  {filters.map((f) => (
                    <button
                      key={f.value}
                      type="button"
                      aria-pressed={activeFilter === f.value}
                      onClick={() => onFilterChange?.(f.value)}
                      className={cn(
                        'px-3 h-8 rounded-lg text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer',
                        activeFilter === f.value
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500 hover:text-slate-900',
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {toolbarRight && <div className="flex flex-wrap items-center gap-2 lg:ml-auto">{toolbarRight}</div>}
        </div>
      )}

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
        <>
          <ul className="md:hidden divide-y divide-slate-100">
            {visible.map((row, idx) => (
              <RowCard
                key={row.daily_work_log?.name || row.name || row.id || idx}
                row={row}
                columns={columns}
                onRowClick={onRowClick}
              />
            ))}
          </ul>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200">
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
                          col.className,
                        )}
                      >
                        {label && sortable.has(col.key) ? (
                          <button
                            type="button"
                            onClick={() => toggleSort(col.key)}
                            className={cn(
                              'group inline-flex items-center gap-1 cursor-pointer hover:text-slate-900',
                              active && 'text-indigo-600',
                            )}
                          >
                            {label}
                            <SortIcon
                              className={cn(
                                'h-3 w-3',
                                !active && 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
                              )}
                            />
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
                          col.cellClassName,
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
        </>
      )}

      {!loading && rows.length > 0 && (
        <div className="px-4 sm:px-5 py-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between gap-3 min-h-12">
          <span className="font-mono-num">
            {rows.length === data.length
              ? `${rows.length} ${rows.length === 1 ? 'record' : 'records'}`
              : `${rows.length} of ${data.length} records`}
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
