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
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  Menu,
  X,
  Moon,
  Sun,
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
import { useTheme } from '@/lib/theme';
import { useAuth } from '@/components/auth/AuthContext';
import { EmployeeAvatar } from '@/components/ui';
import { BrandMark } from '@/components/BrandMark';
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
          { to: '/my-profile', label: 'My Profile', icon: UserCircle },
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
          { to: '/tools', label: 'Assets & Tools', icon: Hammer },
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
          { to: '/my-profile', label: 'My Profile', icon: UserCircle },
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
          { to: '/tools', label: 'Assets & Tools', icon: Hammer },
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
          { to: '/my-profile', label: 'My Profile', icon: UserCircle },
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
      { to: '/field/payslips', label: 'Payslips', icon: Wallet },
    ];
  }
  if (role === 'Supervisor') {
    return [
      { to: '/supervisor/attendance', label: 'Team', icon: ClipboardCheck },
      { to: '/supervisor/verification', label: 'Verify', icon: ListChecks },
      { to: '/inventory', label: 'Stock', icon: Boxes },
      { to: '/tools', label: 'Assets', icon: Hammer },
    ];
  }
  return [
    { to: '/admin', label: 'Home', icon: LayoutDashboard, end: true },
    { to: '/supervisor/attendance', label: 'Team', icon: ClipboardCheck },
    { to: '/supervisor/verification', label: 'Verify', icon: ListChecks },
    { to: '/billing', label: 'Billing', icon: Receipt },
  ];
}

const COUNT_TONES = {
  amber: 'bg-amber-400 text-ink',
  rose: 'bg-rose-500 text-white',
  blue: 'bg-white/15 text-white',
};

function SidebarNav({ groups, getCount, collapsed = false, onNavigate }) {
  return (
    <nav className="flex-1 overflow-y-auto py-5 px-3 space-y-6 sidebar-scroll" aria-label="Main">
      {groups.map((group) => (
        <div key={group.label}>
          {!collapsed && <p className="px-3 mb-1.5 text-xs font-medium text-white/45">{group.label}</p>}
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const count = getCount(item.to);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  title={collapsed ? item.label : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    cn(
                      'group relative flex items-center gap-3 h-10 px-3 rounded-xl text-sm font-medium transition-colors',
                      isActive ? 'bg-white/10 text-white' : 'text-white/65 hover:text-white hover:bg-white/5',
                      collapsed && 'justify-center px-0'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span className="absolute -left-3 top-2 bottom-2 w-1 rounded-r-full bg-hivis" aria-hidden="true" />
                      )}
                      <Icon className={cn('h-[18px] w-[18px] shrink-0', isActive && 'text-hivis')} />
                      {!collapsed && <span className="truncate flex-1">{item.label}</span>}
                      {count &&
                        (collapsed ? (
                          <span className={cn('absolute top-1.5 right-2 h-2 w-2 rounded-full', COUNT_TONES[count.tone])} />
                        ) : (
                          <span
                            className={cn(
                              'min-w-5 h-5 px-1.5 inline-flex items-center justify-center text-[11px] font-bold font-mono-num rounded-full shrink-0',
                              COUNT_TONES[count.tone]
                            )}
                          >
                            {count.value}
                          </span>
                        ))}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-3 min-w-0">
      <BrandMark />
      <p className="text-[15px] font-bold font-wide leading-[1.1] text-white">
        Workforce
        <br />
        Management
      </p>
    </div>
  );
}

const iconButton =
  'inline-flex items-center justify-center h-10 w-10 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer';

export function AppLayout({ children }) {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('wf_sidebar') === 'collapsed';
    } catch {
      return false;
    }
  });
  const { dark, toggle } = useTheme();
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

  const getCount = (to) => {
    if (to === '/supervisor/verification' && badges.pending_verifications > 0) {
      return { value: badges.pending_verifications, tone: 'amber' };
    }
    if (to === '/inventory' && badges.low_stock_items > 0) {
      return { value: badges.low_stock_items, tone: 'rose' };
    }
    if (to === '/billing' && badges.unpaid_invoices > 0) {
      return { value: badges.unpaid_invoices, tone: 'blue' };
    }
    return null;
  };

  const handleLogout = async () => {
    await logout();
    navigate('/workforce-login');
  };

  const toggleSidebar = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem('wf_sidebar', c ? 'open' : 'collapsed');
      } catch {
        // the choice lasts for this visit
      }
      return !c;
    });

  const userName = user?.full_name || user?.user || 'User';
  const ThemeIcon = dark ? Sun : Moon;
  const themeLabel = dark ? 'Switch to light theme' : 'Switch to dark theme';
  const SidebarIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <div
      className="min-h-screen bg-canvas flex flex-col lg:flex-row"
      style={{ '--sidebar-w': collapsed ? '76px' : '264px' }}
    >
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-indigo-600 focus:text-white"
      >
        Skip to content
      </a>

      <aside className="hidden lg:flex print:hidden flex-col blueprint shrink-0 transition-[width] duration-200 sticky top-0 h-screen z-30 w-[var(--sidebar-w)]">
        <div className={cn('h-20 px-5 flex items-center', collapsed && 'justify-center px-0')}>
          {collapsed ? <BrandMark /> : <Brand />}
        </div>

        <SidebarNav groups={navGroups} getCount={getCount} collapsed={collapsed} />

        <div className="p-3 border-t border-white/10">
          <div className={cn('flex items-center gap-1', collapsed && 'flex-col')}>
            <Link
              to="/my-profile"
              title="My profile"
              className="flex items-center gap-3 flex-1 min-w-0 p-2 rounded-xl hover:bg-white/5 transition-colors"
            >
              <EmployeeAvatar name={userName} size="sm" />
              {!collapsed && (
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-white truncate">{userName}</span>
                  <span className="block text-xs text-white/55 truncate">{role}</span>
                </span>
              )}
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="p-2.5 rounded-xl text-white/55 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 pb-24 lg:pb-0 print:pb-0">
        <header className="sticky top-0 z-20 h-16 bg-canvas/85 backdrop-blur-md border-b border-slate-200/70 px-4 sm:px-6 lg:px-8 flex items-center gap-2 sm:gap-3 print:hidden">
          <button
            type="button"
            onClick={toggleSidebar}
            className={cn(iconButton, 'hidden lg:inline-flex -ml-2.5')}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <SidebarIcon className="h-[18px] w-[18px]" />
          </button>
          <BrandMark className="lg:hidden h-8 w-8" />
          <p className="text-sm font-semibold text-slate-900 truncate">{currentNav?.label || 'Workspace'}</p>

          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="hidden md:flex items-center gap-2.5 w-72 h-10 px-3 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-sm text-slate-500 transition-colors cursor-pointer"
            >
              <Search className="h-4 w-4 shrink-0" />
              <span className="truncate flex-1 text-left">Search or jump to</span>
              <kbd className="px-1.5 py-0.5 text-[11px] font-semibold font-sans text-slate-500 bg-slate-100 rounded-md">
                Ctrl K
              </kbd>
            </button>
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className={cn(iconButton, 'md:hidden')}
              aria-label="Search"
            >
              <Search className="h-[18px] w-[18px]" />
            </button>
            <button type="button" onClick={toggle} className={iconButton} aria-label={themeLabel} title={themeLabel}>
              <ThemeIcon className="h-[18px] w-[18px]" />
            </button>
            <Link to="/my-profile" className="lg:hidden ml-1" aria-label="My profile">
              <EmployeeAvatar name={userName} size="sm" />
            </Link>
          </div>
        </header>

        <main id="main" className="page-enter flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      <nav
        aria-label="Quick navigation"
        className="lg:hidden print:hidden fixed bottom-0 inset-x-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pointer-events-none"
      >
        <div className="pointer-events-auto mx-auto max-w-md grid grid-cols-5 h-16 p-1.5 rounded-2xl bg-ink ring-1 ring-white/10 shadow-[0_16px_40px_-8px_rgb(10_21_48/0.55)]">
          {mobileTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  cn(
                    'relative flex flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold transition-colors',
                    isActive ? 'bg-hivis text-ink' : 'text-white/70'
                  )
                }
              >
                <Icon className="h-5 w-5" />
                <span className="leading-none">{tab.label}</span>
                {getCount(tab.to) && !location.pathname.startsWith(tab.to) && (
                  <span
                    className={cn(
                      'absolute top-1.5 left-1/2 ml-2 h-2 w-2 rounded-full ring-2 ring-ink',
                      COUNT_TONES[getCount(tab.to).tone]
                    )}
                  />
                )}
              </NavLink>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold text-white/70 cursor-pointer"
          >
            <Menu className="h-5 w-5" />
            <span className="leading-none">Menu</span>
          </button>
        </div>
      </nav>

      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="fixed inset-0 bg-ink/60 backdrop-blur-xs" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 w-[19rem] max-w-[85vw] blueprint h-full flex flex-col rounded-r-3xl overflow-hidden">
            <div className="h-20 px-5 flex items-center justify-between">
              <Brand />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="p-2 rounded-xl text-white/60 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <SidebarNav groups={navGroups} getCount={getCount} onNavigate={() => setMobileMenuOpen(false)} />
            <div className="p-3 border-t border-white/10">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-3 h-11 rounded-xl text-sm font-medium text-white/75 hover:bg-white/5 hover:text-white cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                Sign out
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
