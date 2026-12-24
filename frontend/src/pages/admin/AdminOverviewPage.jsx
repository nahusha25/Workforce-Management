import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Boxes,
  Briefcase,
  Building2,
  CheckCircle2,
  ClipboardList,
  FolderKanban,
  Hammer,
  IndianRupee,
  ListChecks,
  MapPin,
  Package,
  Receipt,
  Table2,
  TrendingUp,
  AlertTriangle,
  ChartColumn,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { useAuth } from '@/components/auth/AuthContext';
import { cn, formatINR, localDate, localDateOffset } from '@/lib/utils';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  KpiCardSkeleton,
  Select,
  Skeleton,
  StatCard,
  StatGroup,
} from '@/components/ui';

const MODULES = [
  { title: 'Clients', to: '/admin/clients', icon: Building2, key: 'clients' },
  { title: 'Projects', to: '/admin/projects', icon: FolderKanban, key: 'projects' },
  { title: 'Sites', to: '/admin/sites', icon: MapPin, key: 'sites' },
  { title: 'Work orders', to: '/admin/work-orders', icon: ClipboardList, key: 'work_orders' },
  { title: 'Activities', to: '/admin/activities', icon: Wrench, key: 'activities' },
  { title: 'Materials', to: '/admin/materials', icon: Package, key: 'materials' },
  { title: 'Employees', to: '/admin/employees', icon: Users, key: 'employees' },
  { title: 'Subcontractors', to: '/admin/subcontractors', icon: Briefcase, key: 'subcontractors' },
];

const ALERT_ICONS = { verification: ListChecks, low_stock: Boxes, assets: Hammer, billing: Receipt };
const ALERT_DOTS = { rose: 'text-rose-400', amber: 'text-amber-400', indigo: 'text-[#95b1ff]' };

const compactINR = (v) =>
  `₹${new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(v)}`;

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  return h < 17 ? 'Good afternoon' : 'Good evening';
}

/** One cell per active employee, lit when they have checked in today. */
function CrewStrip({ present, total }) {
  if (!total) return null;
  const cells = Math.min(total, 60);
  const lit = total > 60 ? Math.round((present / total) * 60) : Math.min(present, cells);
  return (
    <div className="flex flex-wrap gap-1.5 max-w-md" role="img" aria-label={`${present} of ${total} crew checked in`}>
      {Array.from({ length: cells }).map((_, i) => (
        <span
          key={i}
          className={cn(
            'h-9 min-w-3 flex-1 rounded-md',
            i < lit ? 'bg-hivis' : 'bg-white/10 ring-1 ring-inset ring-white/15'
          )}
        />
      ))}
    </div>
  );
}

const SPLIT = [
  { key: 'material_spend', label: 'Material', color: 'var(--chart-2)' },
  { key: 'payroll_cost', label: 'Payroll', color: 'var(--chart-1)' },
  { key: 'margin', label: 'Margin', color: 'var(--chart-3)' },
];

/** What each site earned, and how much of it went on material and pay. Bars share one scale. */
function SiteMargins({ sites }) {
  const active = sites
    .filter((s) => s.billable_value || s.material_spend || s.payroll_cost)
    .sort((a, b) => b.billable_value - a.billable_value);
  const idle = sites.length - active.length;
  const cost = (s) => (s.material_spend || 0) + (s.payroll_cost || 0);
  const scale = Math.max(1, ...active.map((s) => Math.max(s.billable_value || 0, cost(s))));

  if (active.length === 0) {
    return <p className="py-10 text-center text-sm text-slate-500">No site activity in this period.</p>;
  }
  return (
    <>
      <ul className="divide-y divide-slate-100">
        {active.map((site) => (
          <li
            key={site.site}
            className="px-5 sm:px-6 py-4 grid grid-cols-[1fr_auto] md:grid-cols-[minmax(0,11rem)_1fr_8rem_8rem] items-center gap-x-6 gap-y-2.5"
          >
            <p className="text-sm font-semibold text-slate-900 truncate">{site.site_name || site.site}</p>
            <div
              className="order-last md:order-none col-span-2 md:col-span-1 flex h-3 gap-0.5"
              role="img"
              aria-label={SPLIT.map((p) => `${p.label} ${formatINR(site[p.key], 0)}`).join(', ')}
            >
              {SPLIT.filter((p) => site[p.key] > 0).map((p) => (
                <span
                  key={p.key}
                  title={`${p.label} ${formatINR(site[p.key], 0)}`}
                  className="min-w-1 rounded-[4px] animate-grow-x"
                  style={{ width: `${(site[p.key] / scale) * 100}%`, background: p.color }}
                />
              ))}
            </div>
            <p className="hidden md:block text-right text-sm text-slate-600 font-mono-num">
              {formatINR(site.billable_value, 0)}
            </p>
            <p
              className={cn(
                'text-right text-sm font-bold font-mono-num',
                site.margin >= 0 ? 'text-emerald-700' : 'text-rose-700'
              )}
            >
              {formatINR(site.margin, 0)}
            </p>
          </li>
        ))}
      </ul>
      {idle > 0 && (
        <p className="px-5 sm:px-6 py-3 border-t border-slate-100 text-xs text-slate-500">
          {idle} {idle === 1 ? 'site' : 'sites'} with no activity in this period
        </p>
      )}
    </>
  );
}

function ChartTooltip({ active, payload, format = (v) => v }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl bg-white border border-slate-200 shadow-lift px-3 py-2.5 text-xs">
      <p className="font-semibold text-slate-900 mb-1.5">{payload[0].payload.label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-slate-600 mt-1">
          <span className="h-2 w-2 rounded-[2px]" style={{ background: p.fill }} />
          {p.name}
          <span className="ml-auto pl-4 font-bold text-slate-900 font-mono-num">{format(p.value)}</span>
        </p>
      ))}
    </div>
  );
}

const axisTick = { fontSize: 11, fill: 'var(--chart-ink)' };
const cursor = { fill: 'var(--chart-grid)', opacity: 0.45 };

function TrendCharts({ trend }) {
  const margin = { top: 8, right: 4, left: 0, bottom: 0 };
  return (
    <>
      <div className="flex items-center gap-4 text-xs text-slate-600 mb-3">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: 'var(--chart-1)' }} /> Verified work
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: 'var(--chart-2)' }} /> Material spend
        </span>
      </div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={trend} margin={margin} barGap={2} syncId="trend">
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis dataKey="label" hide />
            <YAxis width={52} tick={axisTick} axisLine={false} tickLine={false} tickFormatter={compactINR} />
            <Tooltip cursor={cursor} content={<ChartTooltip format={(v) => formatINR(v, 0)} />} />
            <Bar dataKey="verified_work_value" name="Verified work" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={14} />
            <Bar dataKey="material_spend" name="Material spend" fill="var(--chart-2)" radius={[4, 4, 0, 0]} maxBarSize={14} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="text-xs text-slate-600 mt-4 mb-2">Crew on site</p>
      <div className="h-24">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={trend} margin={margin} syncId="trend">
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} minTickGap={16} />
            <YAxis width={52} tick={axisTick} axisLine={false} tickLine={false} allowDecimals={false} tickCount={3} />
            <Tooltip cursor={cursor} content={<ChartTooltip />} />
            <Bar dataKey="attendance_count" name="Checked in" fill="var(--chart-3)" radius={[4, 4, 0, 0]} maxBarSize={14} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

function TrendTable({ trend }) {
  return (
    <div className="max-h-[21rem] overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-white text-xs text-slate-500">
          <tr className="[&>th]:py-2 [&>th]:font-semibold text-right">
            <th className="text-left">Date</th>
            <th>Verified work</th>
            <th>Material spend</th>
            <th>Crew</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 font-mono-num text-right text-slate-700">
          {trend.map((d) => (
            <tr key={d.date} className="[&>td]:py-2">
              <td className="text-left">{d.label}</td>
              <td>{formatINR(d.verified_work_value, 0)}</td>
              <td>{formatINR(d.material_spend, 0)}</td>
              <td>{d.attendance_count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AdminOverviewPage() {
  const { user } = useAuth();
  const [counts, setCounts] = useState(null);
  const [sites, setSites] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [startDate, setStartDate] = useState(() => localDateOffset(-29));
  const [endDate, setEndDate] = useState(() => localDate());
  const [projectSite, setProjectSite] = useState('');
  const [showTable, setShowTable] = useState(false);
  const requestRef = useRef(0);

  useEffect(() => {
    Promise.all([
      callMethod('workforce_management.api.master_data.get_master_data_overview'),
      callMethod('workforce_management.api.master_data.list_sites'),
    ])
      .then(([overview, siteList]) => {
        setCounts(overview);
        setSites(siteList || []);
      })
      .catch((err) => toast.error(err.message));
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!startDate || !endDate) return;
    if (startDate > endDate) {
      setError('The start date is after the end date.');
      return;
    }
    const request = ++requestRef.current;
    setLoading(true);
    setError('');
    try {
      const res = await callMethod('workforce_management.api.analytics.get_executive_dashboard', {
        start_date: startDate,
        end_date: endDate,
        project_site: projectSite || null,
      });
      if (request === requestRef.current) setData(res);
    } catch (err) {
      if (request === requestRef.current) setError(err.message || 'The dashboard could not be loaded.');
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [startDate, endDate, projectSite]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const kpis = data?.kpis || {};
  const trend = data?.daily_trend || [];
  // Jobs with a target first: those are the ones that can fall behind
  const allWorkOrders = data?.work_order_progress || [];
  const workOrders = [...allWorkOrders]
    .sort((a, b) => (Number(b.target_quantity) > 0) - (Number(a.target_quantity) > 0))
    .slice(0, 6);
  const siteFinancials = data?.site_financials || [];
  const alerts = data?.alerts?.items || [];
  const margin = kpis.estimated_gross_margin || 0;
  const siteLabel = sites.find((s) => s.name === projectSite)?.site_name;

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <h1 className="page-title">
            {greeting()}, {(user?.full_name || 'there').split(' ')[0]}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
            {siteLabel ? ` · ${siteLabel}` : ' · All sites'}
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
          <Input
            type="date"
            aria-label="From date"
            value={startDate}
            max={endDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="sm:w-40"
          />
          <Input
            type="date"
            aria-label="To date"
            value={endDate}
            min={startDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="sm:w-40"
          />
          <Select
            aria-label="Site"
            value={projectSite}
            onChange={(e) => setProjectSite(e.target.value)}
            className="col-span-2 sm:w-52"
          >
            <option value="">All sites</option>
            {sites.map((s) => (
              <option key={s.name} value={s.name}>
                {s.site_name || s.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800"
        >
          {error}
          <Button variant="secondary" size="sm" onClick={loadDashboard}>
            Try again
          </Button>
        </div>
      )}

      {/* Today */}
      <section className="blueprint-soft rounded-3xl text-white overflow-hidden grid lg:grid-cols-[1.15fr_1fr]">
        <div className="p-6 sm:p-8">
          <p className="flex items-center gap-2.5 text-sm font-medium text-white/75">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inset-0 rounded-full bg-hivis animate-ping-ring" />
              <span className="relative h-2.5 w-2.5 rounded-full bg-hivis" />
            </span>
            Checked in today
          </p>
          {data ? (
            <>
              <p className="mt-4 flex items-baseline gap-3 font-wide font-mono-num">
                <span className="text-6xl sm:text-7xl font-extrabold tracking-[-0.04em] leading-none">
                  {kpis.today_attendance_count ?? 0}
                </span>
                <span className="text-lg text-white/65 font-semibold">of {kpis.active_employees ?? 0} crew</span>
              </p>
              <div className="mt-7">
                <CrewStrip present={kpis.today_attendance_count || 0} total={kpis.active_employees || 0} />
              </div>
              <Link
                to="/supervisor/attendance"
                className="mt-7 inline-flex items-center gap-2 text-sm font-semibold text-hivis hover:underline underline-offset-4"
              >
                See who is on site <ArrowRight className="h-4 w-4" />
              </Link>
            </>
          ) : (
            <Skeleton className="mt-4 h-40 opacity-15" />
          )}
        </div>

        <div className="border-t lg:border-t-0 lg:border-l border-white/10 p-3 sm:p-5 flex flex-col">
          <p className="px-3 pt-3 pb-2 text-sm font-medium text-white/75">Needs attention</p>
          {data && alerts.length === 0 && (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-2 py-10">
              <CheckCircle2 className="h-7 w-7 text-hivis" />
              <p className="font-semibold">All clear</p>
              <p className="text-sm text-white/60">No reviews, stock or tool issues are waiting.</p>
            </div>
          )}
          {alerts.map((al) => {
            const Icon = ALERT_ICONS[al.type] || AlertTriangle;
            return (
              <Link
                key={al.type}
                to={al.route}
                className="group flex items-center gap-4 px-3 py-3 rounded-2xl hover:bg-white/8 transition-colors"
              >
                <span className="h-10 w-10 rounded-xl bg-white/8 flex items-center justify-center shrink-0">
                  <Icon className={cn('h-[18px] w-[18px]', ALERT_DOTS[al.severity] || ALERT_DOTS.indigo)} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold truncate">{al.title}</span>
                  <span className="block text-xs text-white/60 truncate mt-0.5">{al.description}</span>
                </span>
                <ArrowRight className="h-4 w-4 text-white/40 group-hover:text-white group-hover:translate-x-0.5 transition" />
              </Link>
            );
          })}
        </div>
      </section>

      {/* Selected period */}
      {!data ? (
        <KpiCardSkeleton count={4} />
      ) : (
        <StatGroup className={cn('transition-opacity', loading && 'opacity-60')}>
          <StatCard
            label="Verified work"
            value={formatINR(kpis.verified_billable_value, 0)}
            subtext="Approved and billable in this period"
            icon={IndianRupee}
            tone="indigo"
          />
          <StatCard
            label="Material and payroll cost"
            value={formatINR((kpis.material_spend || 0) + (kpis.payroll_cost || 0), 0)}
            subtext={`${formatINR(kpis.material_spend, 0)} material, ${formatINR(kpis.payroll_cost, 0)} payroll`}
            icon={Wallet}
            tone="amber"
          />
          <StatCard
            label="Estimated margin"
            value={formatINR(margin, 0)}
            subtext={`${kpis.estimated_margin_pct ?? 0}% of verified work`}
            icon={TrendingUp}
            tone={margin >= 0 ? 'emerald' : 'rose'}
          />
          <StatCard
            label="Outstanding from clients"
            value={formatINR(kpis.outstanding_receivables, 0)}
            subtext="Issued invoices not yet paid"
            icon={Receipt}
            tone="slate"
          />
        </StatGroup>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Last 14 days</CardTitle>
              <CardDescription>Work approved, material used and crew present each day</CardDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              icon={showTable ? ChartColumn : Table2}
              onClick={() => setShowTable((v) => !v)}
            >
              {showTable ? 'Chart' : 'Table'}
            </Button>
          </CardHeader>
          <CardContent>
            {!data ? <Skeleton className="h-80" /> : showTable ? <TrendTable trend={trend} /> : <TrendCharts trend={trend} />}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5 flex flex-col">
          <CardHeader>
            <div>
              <CardTitle>Work order progress</CardTitle>
              <CardDescription>Approved quantity against target</CardDescription>
            </div>
            <Link to="/admin/work-orders" className="text-sm font-semibold text-indigo-600 hover:underline whitespace-nowrap">
              {allWorkOrders.length > workOrders.length ? `View all ${allWorkOrders.length}` : 'View all'}
            </Link>
          </CardHeader>
          <CardContent className="space-y-5">
            {data && workOrders.length === 0 && (
              <p className="text-sm text-slate-500 py-10 text-center">No open work orders.</p>
            )}
            {workOrders.map((wo) => {
              const hasTarget = Number(wo.target_quantity) > 0;
              return (
                <div key={wo.work_order}>
                  <div className="flex items-baseline justify-between gap-4">
                    <p className="min-w-0 text-sm font-semibold text-slate-900 truncate">{wo.title}</p>
                    <p className="shrink-0 text-sm font-bold font-mono-num text-slate-900">
                      {hasTarget ? `${wo.completion_pct}%` : `${wo.completed_quantity} ${wo.uom}`}
                    </p>
                  </div>
                  {hasTarget && (
                    <div className="mt-2 h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-indigo-500 rounded-full animate-grow-x"
                        style={{ width: `${Math.min(100, wo.completion_pct)}%` }}
                      />
                    </div>
                  )}
                  <p className="mt-1 text-xs text-slate-500 truncate font-mono-num">
                    {hasTarget
                      ? `${wo.completed_quantity} of ${wo.target_quantity} ${wo.uom}, ${wo.site}`
                      : `No target set, ${wo.site}`}
                  </p>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <CardHeader className="flex-wrap">
          <div>
            <CardTitle>Margin by site</CardTitle>
            <CardDescription>Verified work less material and payroll for the selected period</CardDescription>
          </div>
        </CardHeader>
        <div className="px-5 sm:px-6 py-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
          {SPLIT.map((p) => (
            <span key={p.key} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: p.color }} /> {p.label}
            </span>
          ))}
          <span className="hidden md:flex ml-auto gap-6 text-right font-semibold text-slate-500">
            <span className="w-32">Verified work</span>
            <span className="w-32">Margin</span>
          </span>
        </div>
        {data ? <SiteMargins sites={siteFinancials} /> : <Skeleton className="h-40 m-5" />}
      </Card>

      <section>
        <h2 className="text-base font-bold text-slate-900 mb-3">Records</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-px overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-200/80 shadow-card">
          {MODULES.map(({ title, to, icon, key }) => (
            <Link
              key={to}
              to={to}
              className="group flex items-center gap-3 px-4 sm:px-5 h-14 bg-white hover:text-indigo-600 text-slate-800 transition-colors focus-visible:-outline-offset-2"
            >
              {React.createElement(icon, {
                className: 'h-[18px] w-[18px] shrink-0 text-slate-400 group-hover:text-indigo-600 transition-colors',
              })}
              <span className="text-sm font-semibold truncate">{title}</span>
              <span className="ml-auto text-sm font-mono-num text-slate-500">{counts?.[key] ?? ''}</span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
