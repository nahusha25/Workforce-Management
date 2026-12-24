import React, { useEffect, useState } from 'react';
import {
  UserCircle,
  Phone,
  Mail,
  MapPin,
  Shield,
  Briefcase,
  UserCheck,
  Navigation,
} from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { Badge, Card, CardContent, CardHeader, CardTitle, CardDescription, EmptyState, Skeleton } from '@/components/ui';

export function ProfilePage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await callMethod('workforce_management.api.auth.get_my_profile');
        if (active) setData(res);
      } catch (err) {
        toast.error(err.message || 'Failed to load profile');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-32 w-full" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Skeleton className="h-52 w-full" />
          <Skeleton className="h-52 w-full" />
        </div>
      </div>
    );
  }

  const ctx = data?.context;
  const profile = data?.profile;
  const supervisor = data?.supervisor;
  const assignedSites = data?.assigned_sites || [];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <Card>
        <CardContent className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center text-xl font-bold shrink-0">
              {(profile?.full_name || ctx?.full_name || ctx?.user || 'U')[0].toUpperCase()}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="page-title">
                  {profile?.full_name || ctx?.full_name || ctx?.user}
                </h1>
                {profile?.employee_code && (
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-xs font-mono-num font-semibold text-slate-700">
                    {profile.employee_code}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <Badge tone="indigo" dot>
                  {profile?.system_role || ctx?.primary_role}
                </Badge>
                {profile?.classification && (
                  <Badge tone={profile.classification === 'Regular' ? 'emerald' : 'amber'}>
                    {profile.classification}
                  </Badge>
                )}
                <Badge tone={profile?.status === 'Inactive' ? 'rose' : 'emerald'} dot>
                  {profile?.status || 'Active'}
                </Badge>
              </div>
            </div>
          </div>

          {profile?.trade_roles?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {profile.trade_roles.map((trade) => (
                <Badge key={trade} tone="slate">
                  {trade}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Contact & Employment Details */}
        <Card>
          <CardHeader className="flex-col items-start gap-0">
            <CardTitle className="flex items-center gap-2">
              <UserCircle className="h-4 w-4 text-indigo-600" />
              Contact & Employment Details
            </CardTitle>
            <CardDescription>System identity and compensation configuration</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5" /> Mobile Number
                </p>
                <p className="font-mono-num font-semibold text-slate-900 mt-1">
                  {profile?.mobile_number || '—'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5" /> Email / User ID
                </p>
                <p className="font-medium text-slate-900 mt-1 truncate">
                  {profile?.email || ctx?.user || '—'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5" /> System Role
                </p>
                <p className="font-medium text-slate-900 mt-1">
                  {profile?.system_role || ctx?.primary_role}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Briefcase className="h-3.5 w-3.5" /> Pay Basis
                </p>
                <p className="font-medium text-slate-900 mt-1">
                  {profile ? `${profile.pay_basis} (${profile.pay_rate ?? 0})` : 'System Account'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Reporting Supervisor */}
        <Card>
          <CardHeader className="flex-col items-start gap-0">
            <CardTitle className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-indigo-600" />
              Reporting Supervisor
            </CardTitle>
            <CardDescription>Primary escalation & attendance review contact</CardDescription>
          </CardHeader>
          <CardContent>
            {supervisor ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-slate-900">{supervisor.full_name}</p>
                    <p className="text-xs font-mono-num text-slate-500 mt-0.5">{supervisor.employee_code}</p>
                  </div>
                  <Badge tone="indigo">{supervisor.system_role || 'Supervisor'}</Badge>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-200 text-xs">
                  <div className="flex items-center gap-1.5 text-slate-600">
                    <Phone className="h-3.5 w-3.5 text-slate-400" />
                    <span className="font-mono-num">{supervisor.mobile_number || '—'}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-600 truncate">
                    <Mail className="h-3.5 w-3.5 text-slate-400" />
                    <span className="truncate">{supervisor.email || '—'}</span>
                  </div>
                </div>
              </div>
            ) : (
              <EmptyState
                icon={UserCheck}
                title="No supervisor assigned"
                description="Your profile does not currently have a reporting supervisor linked."
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Assigned Project Sites */}
      <Card>
        <CardHeader className="flex-col items-start gap-0">
          <CardTitle className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-indigo-600" />
            Assigned Project Sites ({assignedSites.length})
          </CardTitle>
          <CardDescription>Authorized work locations and permitted GPS geofence radii</CardDescription>
        </CardHeader>
        <CardContent>
          {assignedSites.length === 0 ? (
            <EmptyState
              icon={MapPin}
              title="No assigned sites"
              description="Contact an Administrator to assign project sites to your employee profile."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {assignedSites.map((site) => (
                <div key={site.name} className="p-4 rounded-xl border border-slate-200 bg-white space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-sm text-slate-900">{site.site_name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{site.project}</p>
                    </div>
                    <Badge tone={site.status === 'Active' ? 'emerald' : 'rose'} dot>
                      {site.status}
                    </Badge>
                  </div>
                  {site.address && <p className="text-xs text-slate-600 line-clamp-2">{site.address}</p>}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="font-mono-num text-slate-500 flex items-center gap-1">
                      <Navigation className="h-3 w-3 text-slate-400" />
                      {Number(site.latitude).toFixed(5)}, {Number(site.longitude).toFixed(5)}
                    </span>
                    <span className="font-mono-num font-semibold text-indigo-600">
                      {site.geofence_radius_m} m
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
