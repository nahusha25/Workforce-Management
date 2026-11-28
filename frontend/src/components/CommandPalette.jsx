import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  ArrowRight,
  CornerDownLeft,
  Users,
  MapPin,
  ClipboardList,
  Hammer,
  Receipt,
  Compass,
} from 'lucide-react';
import { callMethod } from '@/lib/api';
import { cn } from '@/lib/utils';

const TYPE_META = {
  employee: { label: 'Employee', icon: Users, tone: 'bg-indigo-50 text-indigo-700' },
  site: { label: 'Site', icon: MapPin, tone: 'bg-emerald-50 text-emerald-700' },
  work_order: { label: 'Work Order', icon: ClipboardList, tone: 'bg-amber-50 text-amber-700' },
  asset: { label: 'Asset', icon: Hammer, tone: 'bg-slate-100 text-slate-700' },
  invoice: { label: 'Invoice', icon: Receipt, tone: 'bg-violet-50 text-violet-700' },
};

export function CommandPalette({ open, onOpen, onClose, navItems = [] }) {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  // Global Ctrl+K / Cmd+K listener
  useEffect(() => {
    const handleGlobalKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (open) {
          onClose?.();
        } else {
          onOpen?.();
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [open, onOpen, onClose]);

  // Reset and focus on open
  useEffect(() => {
    if (open) {
      setQuery('');
      setSearchResults([]);
      setActiveIndex(0);
      const id = setTimeout(() => inputRef.current?.focus(), 20);
      return () => clearTimeout(id);
    }
  }, [open]);

  // Debounced live search (250ms)
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await callMethod('workforce_management.api.analytics.global_search', {
          query: trimmed,
        });
        setSearchResults(res?.results || []);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [query, open]);

  const filteredNav = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return navItems.slice(0, 8);
    return navItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.groupLabel && item.groupLabel.toLowerCase().includes(q))
    );
  }, [navItems, query]);

  const combinedItems = useMemo(() => {
    const navEntries = filteredNav.map((item) => ({
      kind: 'nav',
      id: `nav:${item.to}`,
      title: item.label,
      subtitle: item.groupLabel || 'Navigation',
      route: item.to,
      icon: item.icon || Compass,
    }));

    const recordEntries = searchResults.map((r) => ({
      kind: 'record',
      id: `rec:${r.type}:${r.id}`,
      type: r.type,
      title: r.title,
      subtitle: r.subtitle,
      route: r.route,
    }));

    return [...navEntries, ...recordEntries];
  }, [filteredNav, searchResults]);

  useEffect(() => {
    setActiveIndex(0);
  }, [combinedItems.length, query]);

  const handleSelect = (item) => {
    if (!item?.route) return;
    onClose?.();
    navigate(item.route);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose?.();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (combinedItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % combinedItems.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (combinedItems.length > 0) {
        setActiveIndex((prev) => (prev - 1 + combinedItems.length) % combinedItems.length);
      }
      return;
    }
    if (e.key === 'Enter' && combinedItems[activeIndex]) {
      e.preventDefault();
      handleSelect(combinedItems[activeIndex]);
    }
  };

  if (!open) return null;

  const navCount = filteredNav.length;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4">
      <div
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global Command Palette"
        className="relative z-10 w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
        onKeyDown={handleKeyDown}
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 bg-white">
          <Search className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pages, employees, sites, work orders, assets..."
            className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
          />
          {searching && (
            <span className="h-4 w-4 rounded-full border-2 border-indigo-600 border-t-transparent animate-spin shrink-0" />
          )}
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 rounded">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div className="max-h-[380px] overflow-y-auto p-2 space-y-3">
          {combinedItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              {query.trim().length >= 2 && !searching
                ? `No matching pages or records for "${query.trim()}".`
                : 'Type to filter pages or search records...'}
            </div>
          ) : (
            <>
              {navCount > 0 && (
                <div>
                  <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Quick Navigation
                  </p>
                  <div className="space-y-0.5">
                    {combinedItems.slice(0, navCount).map((item, idx) => {
                      const active = idx === activeIndex;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => handleSelect(item)}
                          className={cn(
                            'w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors cursor-pointer',
                            active ? 'bg-indigo-50 text-indigo-900' : 'text-slate-700 hover:bg-slate-50'
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={cn(
                                'h-7 w-7 rounded-lg flex items-center justify-center shrink-0',
                                active ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-500'
                              )}
                            >
                              {React.createElement(item.icon, { className: 'h-4 w-4' })}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">{item.title}</p>
                              <p className="text-[11px] text-slate-400 truncate">{item.subtitle}</p>
                            </div>
                          </div>
                          <ArrowRight
                            className={cn(
                              'h-3.5 w-3.5 shrink-0',
                              active ? 'text-indigo-600' : 'text-slate-300'
                            )}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {combinedItems.length > navCount && (
                <div>
                  <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Matching Records
                  </p>
                  <div className="space-y-0.5">
                    {combinedItems.slice(navCount).map((item, offset) => {
                      const idx = navCount + offset;
                      const active = idx === activeIndex;
                      const meta = TYPE_META[item.type] || TYPE_META.asset;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => handleSelect(item)}
                          className={cn(
                            'w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors cursor-pointer',
                            active ? 'bg-indigo-50 text-indigo-900' : 'text-slate-700 hover:bg-slate-50'
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={cn(
                                'h-7 w-7 rounded-lg flex items-center justify-center shrink-0',
                                meta.tone
                              )}
                            >
                              {React.createElement(meta.icon, { className: 'h-4 w-4' })}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">{item.title}</p>
                              <p className="text-[11px] text-slate-500 truncate">{item.subtitle}</p>
                            </div>
                          </div>
                          <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 shrink-0">
                            {meta.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[10px] font-semibold">↑</kbd>
              <kbd className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[10px] font-semibold">↓</kbd>
              Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft className="h-3 w-3" /> Open
            </span>
          </div>
          <span>Role-scoped search</span>
        </div>
      </div>
    </div>
  );
}
