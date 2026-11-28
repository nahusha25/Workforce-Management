import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Card } from './Card';
import { TableSkeleton } from './Skeleton';
import { EmptyState } from './EmptyState';
import { cn } from '@/lib/utils';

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

  const filteredData = useMemo(() => {
    if (!search.trim()) return data;
    const q = search.toLowerCase();
    return data.filter((row) => {
      const keys = searchKeys.length > 0 ? searchKeys : Object.keys(row);
      return keys.some((k) => {
        const val = row[k];
        return val !== null && val !== undefined && String(val).toLowerCase().includes(q);
      });
    });
  }, [data, search, searchKeys]);

  return (
    <Card className="overflow-hidden">
      {/* Toolbar */}
      <div className="px-4 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative w-full sm:w-72">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full h-9 pl-9 pr-8 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {filters.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {filters.map((f) => {
                const isActive = activeFilter === f.value;
                return (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => onFilterChange?.(f.value)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer border',
                      isActive
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    )}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {toolbarRight && <div className="flex items-center gap-2 shrink-0">{toolbarRight}</div>}
      </div>

      {/* Table / Loading / Empty */}
      {loading ? (
        <TableSkeleton rows={6} cols={columns.length || 5} />
      ) : filteredData.length === 0 ? (
        <EmptyState
          icon={emptyIcon}
          title={emptyTitle}
          description={search ? `No results matching "${search}".` : emptyDescription}
          actionLabel={!search ? emptyActionLabel : undefined}
          onAction={!search ? onEmptyAction : undefined}
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-50/95 backdrop-blur-xs">
              <tr className="border-b border-slate-200">
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className={cn(
                      'px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 whitespace-nowrap',
                      col.align === 'right' && 'text-right',
                      col.className
                    )}
                  >
                    {col.header || col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredData.map((row, idx) => (
                <tr
                  key={row.name || row.id || idx}
                  onClick={() => onRowClick?.(row)}
                  className={cn(
                    'transition-colors hover:bg-slate-50/90',
                    onRowClick && 'cursor-pointer'
                  )}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={cn(
                        'px-4 py-3.5 text-slate-700 align-middle',
                        col.align === 'right' && 'text-right',
                        col.cellClassName
                      )}
                    >
                      {col.render ? col.render(row) : row[col.key] ?? '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Footer count */}
      {!loading && filteredData.length > 0 && (
        <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/50 text-xs text-slate-500 flex items-center justify-between">
          <span>
            Showing <span className="font-medium text-slate-700 font-mono-num">{filteredData.length}</span> of{' '}
            <span className="font-medium text-slate-700 font-mono-num">{data.length}</span> records
          </span>
        </div>
      )}
    </Card>
  );
}
