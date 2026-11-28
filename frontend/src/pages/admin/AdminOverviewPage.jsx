import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  FolderKanban,
  MapPin,
  Wrench,
  ClipboardList,
  Package,
  Users,
  ArrowRight,
  UsersRound,
  IndianRupee,
  TrendingUp,
  AlertTriangle,
  Receipt,
  Boxes,
  Hammer,
  ListChecks,
  Filter,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { callMethod } from '@/lib/api';
import { formatINR } from '@/lib/utils';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  StatCard,
  KpiCardSkeleton,
  Badge,
  Button,
} from '@/components/ui';

function defaultStartDate() {
  const d = new Date();
  d.setDate(d.getDate() - 29);
  return d.toISOString().slice(0, 10);
}

function defaultEndDate() {
  return new Date().toISOString().slice(0, 10);
}

export function AdminOverviewPage() {
  const [masterStats, setMasterStats] = useState(null);
  const [execData, setExecData] = useState(null);
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);

  const [startDate, setStartDate] = useState(defaultStartDate);
  const [endDate, setEndDate] = useState(defaultEndDate);
  const [projectSite, setProjectSite] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [mStats, eData, siteList] = await Promise.all([
        callMethod('workforce_management.api.master_data.get_master_data_overview'),
        callMethod('workforce_management.api.analytics.get_executive_dashboard', {
          start_date: startDate,
          end_date: endDate,
          project_site: projectSite || null,
        }),
        sites.length
          ? Promise.resolve(sites)
          : callMethod('workforce_management.api.master_data.list_sites'),
      ]);
      setMasterStats(mStats);
      setExecData(eData);
      if (!sites.length && Array.isArray(siteList)) setSites(siteList);
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, projectSite, sites]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const kpis = execData?.kpis || {};
  const trend = execData?.daily_trend || [];
  const workOrders = execData?.work_order_progress || [];
  const siteFinancials = execData?.site_financials || [];
  const alertItems = execData?.alerts?.items || [];

  const modules = [
    {
      title: 'Clients',
      desc: 'Client companies, billing info & tax IDs',
      to: '/admin/clients',
      icon: Building2,
      count: masterStats?.clients ?? 0,
    },
    {
      title: 'Projects',
      desc: 'Client projects, timelines & status',
      to: '/admin/projects',
      icon: FolderKanban,
      count: masterStats?.projects ?? 0,
    },
    {
      title: 'Project Sites',
      desc: 'GPS coordinates, geofence radii & supervisors',
      to: '/admin/sites',
      icon: MapPin,
      count: masterStats?.sites ?? 0,
    },
    {
      title: 'Activities & Rates',
      desc: 'Billable work activities, UOMs & unit rates',
      to: '/admin/activities',
      icon: Wrench,
      count: masterStats?.activities ?? 0,
    },
    {
      title: 'Work Orders',
      desc: 'Site work orders, billing basis & targets',
      to: '/admin/work-orders',
      icon: ClipboardList,
      count: masterStats?.work_orders ?? 0,
    },
    {
      title: 'Materials Catalogue',
      desc: 'Consumable materials & standard unit costs',
      to: '/admin/materials',
      icon: Package,
      count: masterStats?.materials ?? 0,
    },
    {
      title: 'Employees',
      desc: 'Onboarding, roles, pay rates & site access',
      to: '/admin/employees',
      icon: Users,
      count: masterStats?.employees ?? 0,
    },
  ];

  const alertIcons = {
    verification: ListChecks,
    low_stock: Boxes,
    assets: Hammer,
    billing: Receipt,
  };

  return (
    <div className="space-y-6">
      {/* Header & Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Operations Command Center</h1>
          <p className="text-sm text-slate-500 mt-1">
            Live Operations, Financial Margin &amp; Field Execution Overview
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 bg-white p-2 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center gap-1.5 px-2 text-xs font-medium text-slate-500">
            <Filter className="h-3.5 w-3.5" />
            <span>Filters</span>
          </div>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 font-mono-num"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 font-mono-num"
          />
          <select
            value={projectSite}
            onChange={(e) => setProjectSite(e.target.value)}
            className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 max-w-[180px]"
          >
            <option value="">All Project Sites</option>
            {sites.map((s) => (
              <option key={s.name} value={s.name}>
                {s.site_name || s.name}
              </option>
            ))}
          </select>
          {projectSite && (
            <Button variant="ghost" size="sm" onClick={() => setProjectSite('')}>
              Reset
            </Button>
          )}
        </div>
      </div>

      {/* Executive KPIs */}
      {loading && !execData ? (
        <KpiCardSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Today's Attendance Rate"
            value={`${kpis.today_attendance_rate ?? 0}%`}
            subtext={`${kpis.today_attendance_count ?? 0} of ${kpis.active_employees ?? 0} active staff`}
            icon={UsersRound}
            tone="indigo"
            progressPct={kpis.today_attendance_rate ?? 0}
            progressLabel="Checked in"
          />
          <StatCard
            label="Verified Billable Output"
            value={formatINR(kpis.verified_billable_value, 0)}
            subtext={`${kpis.pending_verifications ?? 0} pending verifications`}
            icon={IndianRupee}
            tone="emerald"
          />
          <StatCard
            label="Total Spend & Reimbursements"
            value={formatINR((kpis.material_spend || 0) + (kpis.payroll_cost || 0), 0)}
            subtext={`Mat: ${formatINR(kpis.material_spend, 0)} · Pay: ${formatINR(kpis.payroll_cost, 0)}`}
            icon={Package}
            tone="amber"
          />
          <StatCard
            label="Est. Gross Margin"
            value={formatINR(kpis.estimated_gross_margin, 0)}
            subtext={`${kpis.estimated_margin_pct ?? 0}% margin · AR: ${formatINR(kpis.outstanding_receivables, 0)}`}
            icon={TrendingUp}
            tone={(kpis.estimated_gross_margin || 0) >= 0 ? 'emerald' : 'rose'}
          />
        </div>
      )}

      {/* Actionable Alerts Strip */}
      {alertItems.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {alertItems.map((al) => {
            const Icon = alertIcons[al.type] || AlertTriangle;
            const toneStyles =
              al.severity === 'rose'
                ? 'border-rose-200 bg-rose-50/60 hover:bg-rose-50 text-rose-800'
                : al.severity === 'amber'
                ? 'border-amber-200 bg-amber-50/60 hover:bg-amber-50 text-amber-800'
                : 'border-indigo-200 bg-indigo-50/60 hover:bg-indigo-50 text-indigo-800';
            return (
              <Link
                key={al.type}
                to={al.route}
                className={`p-3.5 rounded-xl border transition-all flex items-center justify-between gap-3 ${toneStyles}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{al.title}</p>
                    <p className="text-[11px] opacity-80 truncate">{al.description}</p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 opacity-70" />
              </Link>
            );
          })}
        </div>
      )}

      {/* Analytics Grid: 14-Day Trend & Work Order Progress */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>14-Day Attendance &amp; Output Trend</CardTitle>
              <p className="text-xs text-slate-500 mt-0.5">
                Daily verified billable work vs. material spend &amp; headcount
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-indigo-500 inline-block" /> Billable
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-amber-400 inline-block" /> Material
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 inline-block" /> Staff
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={trend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => (v >= 1000 ? `₹${(v / 1000).toFixed(0)}k` : `₹${v}`)}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#10B981' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="verified_work_value"
                    name="Verified Work (₹)"
                    fill="#4F46E5"
                    radius={[4, 4, 0, 0]}
                    barSize={14}
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="material_spend"
                    name="Material Spend (₹)"
                    fill="#FBBF24"
                    radius={[4, 4, 0, 0]}
                    barSize={14}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="attendance_count"
                    name="Attendance"
                    stroke="#10B981"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Work Order Progress</CardTitle>
              <p className="text-xs text-slate-500 mt-0.5">Approved quantities vs. targets</p>
            </div>
            <Link
              to="/admin/work-orders"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              View all
            </Link>
          </CardHeader>
          <CardContent className="space-y-4 max-h-72 overflow-y-auto">
            {workOrders.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">No active work orders found.</p>
            ) : (
              workOrders.map((wo) => (
                <div key={wo.work_order} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800 truncate">{wo.title}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {wo.work_order} · {wo.site}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-xs font-semibold font-mono-num text-indigo-600">
                        {wo.completion_pct}%
                      </span>
                      <p className="text-[11px] font-mono-num text-slate-500">
                        {wo.completed_quantity} / {wo.target_quantity} {wo.uom}
                      </p>
                    </div>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, wo.completion_pct)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Site Financial Breakdown */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Site Financial Breakdown</CardTitle>
            <p className="text-xs text-slate-500 mt-0.5">
              Verified billable output vs. material spend &amp; site payroll for the selected period
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="slate">Assets: {kpis.asset_counts?.total ?? 0}</Badge>
            <Badge tone="emerald">Available: {kpis.asset_counts?.available ?? 0}</Badge>
            <Badge tone="indigo">Assigned: {kpis.asset_counts?.assigned ?? 0}</Badge>
          </div>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-50/95 backdrop-blur-xs">
              <tr className="border-y border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500 whitespace-nowrap">
                <th className="py-2.5 px-4">Project Site</th>
                <th className="py-2.5 px-4 text-right">Billable Value</th>
                <th className="py-2.5 px-4 text-right">Material Spend</th>
                <th className="py-2.5 px-4 text-right">Payroll Cost</th>
                <th className="py-2.5 px-4 text-right">Net Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {siteFinancials.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-xs text-slate-400">
                    No site financial activity in this period.
                  </td>
                </tr>
              ) : (
                siteFinancials.map((sf) => (
                  <tr key={sf.site} className="hover:bg-slate-50/90 transition-colors">
                    <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">{sf.site_name || sf.site}</td>
                    <td className="py-3 px-4 text-right font-mono-num tabular-nums text-slate-700 whitespace-nowrap">
                      {formatINR(sf.billable_value, 0)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num tabular-nums text-amber-700 whitespace-nowrap">
                      {formatINR(sf.material_spend, 0)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num tabular-nums text-slate-700 whitespace-nowrap">
                      {formatINR(sf.payroll_cost, 0)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono-num tabular-nums font-semibold whitespace-nowrap ${
                        sf.margin >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {formatINR(sf.margin, 0)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Master Data Directory */}
      <Card>
        <CardHeader>
          <CardTitle>Master Data Directory</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {modules.map((m) => {
              const Icon = m.icon;
              return (
                <Link
                  key={m.to}
                  to={m.to}
                  className="group p-4 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/30 transition-all flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="h-9 w-9 rounded-lg bg-slate-100 group-hover:bg-indigo-100 text-slate-600 group-hover:text-indigo-600 flex items-center justify-center shrink-0 transition-colors">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{m.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{m.desc}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-semibold font-mono-num text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                      {m.count}
                    </span>
                    <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-indigo-600 transition-colors" />
                  </div>
                </Link>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
