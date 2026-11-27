import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { callMethod } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle, StatCard, CardSkeleton } from '@/components/ui';

export function AdminOverviewPage() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    callMethod('workforce_management.api.master_data.get_master_data_overview')
      .then(setStats)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const modules = [
    {
      title: 'Clients',
      desc: 'Client companies, billing info & tax IDs',
      to: '/admin/clients',
      icon: Building2,
      count: stats?.clients ?? 0,
    },
    {
      title: 'Projects',
      desc: 'Client projects, timelines & status',
      to: '/admin/projects',
      icon: FolderKanban,
      count: stats?.projects ?? 0,
    },
    {
      title: 'Project Sites',
      desc: 'GPS coordinates, geofence radii & supervisors',
      to: '/admin/sites',
      icon: MapPin,
      count: stats?.sites ?? 0,
    },
    {
      title: 'Activities & Rates',
      desc: 'Billable work activities, UOMs & unit rates',
      to: '/admin/activities',
      icon: Wrench,
      count: stats?.activities ?? 0,
    },
    {
      title: 'Work Orders',
      desc: 'Site work orders, billing basis & targets',
      to: '/admin/work-orders',
      icon: ClipboardList,
      count: stats?.work_orders ?? 0,
    },
    {
      title: 'Materials Catalogue',
      desc: 'Consumable materials & standard unit costs',
      to: '/admin/materials',
      icon: Package,
      count: stats?.materials ?? 0,
    },
    {
      title: 'Employees',
      desc: 'Onboarding, roles, pay rates & site access',
      to: '/admin/employees',
      icon: Users,
      count: stats?.employees ?? 0,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">Operations Command Center</h1>
        <p className="text-sm text-slate-500 mt-1">
          Phase 1 · Role-Based Access & Master Data Management
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Active Employees"
            value={stats?.active_employees ?? 0}
            subtext={`${stats?.employees ?? 0} total onboarded`}
            icon={Users}
            tone="indigo"
          />
          <StatCard
            label="Active Project Sites"
            value={stats?.active_sites ?? 0}
            subtext={`${stats?.sites ?? 0} geofenced locations`}
            icon={MapPin}
            tone="emerald"
          />
          <StatCard
            label="Open Work Orders"
            value={stats?.open_work_orders ?? 0}
            subtext={`${stats?.work_orders ?? 0} total work orders`}
            icon={ClipboardList}
            tone="amber"
          />
          <StatCard
            label="Active Projects"
            value={stats?.active_projects ?? 0}
            subtext={`Across ${stats?.active_clients ?? 0} active clients`}
            icon={FolderKanban}
            tone="slate"
          />
        </div>
      )}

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
