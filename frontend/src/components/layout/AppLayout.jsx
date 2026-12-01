import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Building2,
  FolderKanban,
  MapPin,
  Wrench,
  ClipboardList,
  Package,
  Users,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  LayoutDashboard,
  Clock,
  ClipboardCheck,
  ClipboardEdit,
  ListChecks,
  UserCircle,
  Boxes,
  Hammer,
  Wallet,
  Receipt,
  Search,
  Briefcase,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { callMethod } from '@/lib/api';
import { useAuth } from '@/components/auth/AuthContext';
import { Badge } from '@/components/ui';
import { CommandPalette } from '@/components/CommandPalette';

function getNavGroups(role) {
  const isAdminOrDirector = role === 'Administrator' || role === 'Director';
  const isSupervisor = role === 'Supervisor';

  if (role === 'Field Employee') {
    return [
      {
        label: 'Field Operations',
        items: [
          { to: '/field/attendance', label: 'My Attendance', icon: Clock },
          { to: '/field/work-log', label: 'Daily Work Log', icon: ClipboardEdit },
          { to: '/field/assets', label: 'My Tools', icon: Hammer },
          { to: '/field/payslips', label: 'My Payslips', icon: Wallet },
        ],
      },
      {
        label: 'Account',
        items: [
          { to: '/profile', label: 'My Profile', icon: UserCircle },
        ],
      },
    ];
  }

  if (isSupervisor) {
    return [
      {
        label: 'Supervisor',
        items: [
          { to: '/supervisor/attendance', label: 'Team Attendance', icon: ClipboardCheck },
          { to: '/supervisor/verification', label: 'Verification Queue', icon: ListChecks },
          { to: '/inventory', label: 'Site Inventory', icon: Boxes },
          { to: '/assets', label: 'Assets & Tools', icon: Hammer },
        ],
      },
      {
        label: 'Field Operations',
        items: [
          { to: '/field/attendance', label: 'My Attendance', icon: Clock },
          { to: '/field/work-log', label: 'Daily Work Log', icon: ClipboardEdit },
          { to: '/field/assets', label: 'My Tools', icon: Hammer },
          { to: '/field/payslips', label: 'My Payslips', icon: Wallet },
        ],
      },
      {
        label: 'Account',
        items: [
          { to: '/profile', label: 'My Profile', icon: UserCircle },
        ],
      },
    ];
  }

  if (isAdminOrDirector) {
    return [
      {
        label: 'Overview',
        items: [
          { to: '/admin', label: 'Command Center', icon: LayoutDashboard, end: true },
        ],
      },
      {
        label: 'Operations',
        items: [
          { to: '/supervisor/attendance', label: 'Team Attendance', icon: ClipboardCheck },
          { to: '/supervisor/verification', label: 'Verification Queue', icon: ListChecks },
          { to: '/inventory', label: 'Site Inventory', icon: Boxes },
          { to: '/assets', label: 'Assets & Tools', icon: Hammer },
        ],
      },
      {
        label: 'Finance',
        items: [
          { to: '/payroll', label: 'Payroll', icon: Wallet },
          { to: '/billing', label: 'Client Billing', icon: Receipt },
        ],
      },
      {
        label: 'Master Data',
        items: [
          { to: '/admin/clients', label: 'Clients', icon: Building2 },
          { to: '/admin/projects', label: 'Projects', icon: FolderKanban },
          { to: '/admin/sites', label: 'Project Sites', icon: MapPin },
          { to: '/admin/activities', label: 'Activities & Rates', icon: Wrench },
          { to: '/admin/work-orders', label: 'Work Orders', icon: ClipboardList },
          { to: '/admin/materials', label: 'Materials Catalogue', icon: Package },
          { to: '/admin/employees', label: 'Employees', icon: Users },
          { to: '/admin/subcontractors', label: 'Subcontractors', icon: Briefcase },
        ],
      },
      {
        label: 'Account',
        items: [
          { to: '/profile', label: 'My Profile', icon: UserCircle },
        ],
      },
    ];
  }

  return [];
}

function getMobileTabs(role) {
  if (role === 'Field Employee') {
    return [
      { to: '/field/attendance', label: 'Attendance', icon: Clock },
      { to: '/field/work-log', label: 'Work Log', icon: ClipboardEdit },
      { to: '/field/assets', label: 'My Tools', icon: Hammer },
      { to: '/profile', label: 'Profile', icon: UserCircle },
    ];
  }
  if (role === 'Supervisor') {
    return [
      { to: '/supervisor/attendance', label: 'Team', icon: ClipboardCheck },
      { to: '/supervisor/verification', label: 'Verify', icon: ListChecks },
      { to: '/inventory', label: 'Stock', icon: Boxes },
      { to: '/assets', label: 'Assets', icon: Hammer },
    ];
  }
  return [
    { to: '/admin', label: 'Home', icon: LayoutDashboard, end: true },
    { to: '/inventory', label: 'Stock', icon: Boxes },
    { to: '/assets', label: 'Assets', icon: Hammer },
    { to: '/profile', label: 'Profile', icon: UserCircle },
  ];
}

export function AppLayout({ children }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [badges, setBadges] = useState({
    pending_verifications: 0,
    low_stock_items: 0,
    unpaid_invoices: 0,
  });
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const role = user?.primary_role || 'Field Employee';
  const navGroups = useMemo(() => getNavGroups(role), [role]);
  const mobileTabs = useMemo(() => getMobileTabs(role), [role]);

  const allNavItems = useMemo(
    () => navGroups.flatMap((g) => g.items.map((i) => ({ ...i, groupLabel: g.label }))),
    [navGroups]
  );
  const currentNav =
    allNavItems.find((i) => (i.end ? location.pathname === i.to : location.pathname.startsWith(i.to))) ||
    allNavItems[0];

  const fetchBadges = useCallback(async () => {
    if (!user?.user || role === 'Field Employee') return;
    try {
      const res = await callMethod('workforce_management.api.analytics.get_sidebar_badges');
      if (res) {
        setBadges({
          pending_verifications: Number(res.pending_verifications || 0),
          low_stock_items: Number(res.low_stock_items || 0),
          unpaid_invoices: Number(res.unpaid_invoices || 0),
        });
      }
    } catch {
      // silent background refresh
    }
  }, [user?.user, role]);

  useEffect(() => {
    fetchBadges();
    const interval = setInterval(fetchBadges, 60000);
    const onFocus = () => fetchBadges();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [fetchBadges, location.pathname]);

  const getItemBadge = (to) => {
    if (to === '/supervisor/verification' && badges.pending_verifications > 0) {
      return {
        count: badges.pending_verifications,
        cls: 'bg-amber-500/20 text-amber-300 border-amber-400/30',
      };
    }
    if (to === '/inventory' && badges.low_stock_items > 0) {
      return {
        count: badges.low_stock_items,
        cls: 'bg-rose-500/20 text-rose-300 border-rose-400/30',
      };
    }
    if (to === '/billing' && badges.unpaid_invoices > 0) {
      return {
        count: badges.unpaid_invoices,
        cls: 'bg-indigo-500/25 text-indigo-200 border-indigo-400/30',
      };
    }
    return null;
  };

  const handleLogout = async () => {
    await logout();
    navigate('/workforce-login');
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:flex print:hidden flex-col bg-[#0F172A] text-slate-300 border-r border-slate-800 shrink-0 transition-all duration-200 sticky top-0 h-screen z-30',
          collapsed ? 'w-[72px]' : 'w-64'
        )}
      >
        {/* Brand */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800/80">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="h-9 w-9 rounded-lg bg-[#4F46E5] flex items-center justify-center text-white font-bold shrink-0 shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-white tracking-tight leading-tight truncate">
                  Workforce Management
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-none truncate">
                  Field Operations
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-6 sidebar-scroll">
          {navGroups.map((group) => (
            <div key={group.label}>
              {!collapsed && (
                <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {group.label}
                </p>
              )}
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const itemBadge = getItemBadge(item.to);
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      title={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                          isActive
                            ? 'bg-[#1E293B] text-white shadow-xs border border-slate-700/60'
                            : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60',
                          collapsed && 'justify-center px-0'
                        )
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed && <span className="truncate flex-1">{item.label}</span>}
                      {!collapsed && itemBadge && (
                        <span
                          className={cn(
                            'px-1.5 py-0.5 text-[10px] font-semibold font-mono-num tabular-nums rounded-full border leading-none shrink-0',
                            itemBadge.cls
                          )}
                        >
                          {itemBadge.count}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* User Footer */}
        <div className="p-3 border-t border-slate-800/80">
          <div
            className={cn(
              'flex items-center gap-3 p-2 rounded-lg bg-slate-800/50',
              collapsed && 'justify-center'
            )}
          >
            <Link
              to="/profile"
              className="flex items-center gap-3 flex-1 min-w-0 hover:opacity-90 transition-opacity"
              title="View Profile"
            >
              <div className="h-8 w-8 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 flex items-center justify-center text-xs font-bold shrink-0">
                {(user?.full_name || user?.user || 'A')[0].toUpperCase()}
              </div>
              {!collapsed && (
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {user?.full_name || user?.user || 'User'}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">{role}</p>
                </div>
              )}
            </Link>
            {!collapsed && (
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-0 print:pb-0">
        {/* Sticky Header */}
        <header className="sticky top-0 z-20 h-16 bg-white/90 backdrop-blur border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span>Workforce Management</span>
                <span>/</span>
                <span className="text-slate-600 font-medium">{currentNav?.label || 'Workspace'}</span>
              </div>
            </div>
          </div>

          {/* Global Command Palette Trigger */}
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            className="hidden md:flex items-center justify-between gap-3 w-full max-w-sm h-9 px-3 rounded-lg bg-slate-50 hover:bg-slate-100/80 border border-slate-200/90 text-xs text-slate-400 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <span className="truncate">Search pages, sites, employees…</span>
            </span>
            <kbd className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 bg-white border border-slate-200 rounded shrink-0">
              Ctrl K
            </kbd>
          </button>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="md:hidden p-2 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              aria-label="Search"
            >
              <Search className="h-4 w-4" />
            </button>
            <Link to="/profile" className="hidden sm:inline-flex items-center gap-2 text-xs text-slate-600 hover:text-slate-900">
              <span className="font-medium">{user?.full_name || user?.user}</span>
            </Link>
            <Badge tone="indigo" dot>
              {role}
            </Badge>
            <button
              type="button"
              onClick={handleLogout}
              className="lg:hidden p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        className={cn(
          'lg:hidden print:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-white border-t border-slate-200 grid items-center px-1',
          mobileTabs.length === 2 ? 'grid-cols-3' : mobileTabs.length === 3 ? 'grid-cols-4' : 'grid-cols-5'
        )}
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium transition-colors',
                  isActive ? 'text-[#4F46E5]' : 'text-slate-500'
                )
              }
            >
              <Icon className="h-5 w-5" />
              <span>{tab.label}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium text-slate-500"
        >
          <Menu className="h-5 w-5" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile Slide-Over Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 w-72 bg-[#0F172A] text-slate-200 h-full flex flex-col p-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-[#4F46E5] flex items-center justify-center text-white">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <span className="font-bold text-white text-sm">Workforce Management</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-4 space-y-5 sidebar-scroll">
              {navGroups.map((group) => (
                <div key={group.label}>
                  <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {group.label}
                  </p>
                  <div className="space-y-1">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const itemBadge = getItemBadge(item.to);
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={item.end}
                          onClick={() => setMobileMenuOpen(false)}
                          className={({ isActive }) =>
                            cn(
                              'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium',
                              isActive ? 'bg-[#1E293B] text-white' : 'text-slate-400 hover:text-white'
                            )
                          }
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="flex-1 truncate">{item.label}</span>
                          {itemBadge && (
                            <span
                              className={cn(
                                'px-1.5 py-0.5 text-[10px] font-semibold font-mono-num tabular-nums rounded-full border leading-none shrink-0',
                                itemBadge.cls
                              )}
                            >
                              {itemBadge.count}
                            </span>
                          )}
                        </NavLink>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div className="pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-rose-400 hover:bg-slate-800"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}
      <CommandPalette
        open={cmdOpen}
        onOpen={() => setCmdOpen(true)}
        onClose={() => setCmdOpen(false)}
        navItems={allNavItems}
      />
    </div>
  );
}
