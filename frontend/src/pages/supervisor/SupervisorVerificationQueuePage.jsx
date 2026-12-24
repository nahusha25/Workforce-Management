import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  ClipboardCheck,
  Camera,
  IndianRupee,
  AlertTriangle,
  ChevronRight,
} from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { formatINR, localDate } from '@/lib/utils';
import {
  Badge,
  Button,
  DataTable,
  EmployeeAvatar,
  Input,
  KpiCardSkeleton,
  Select,
  StatCard,
  StatGroup,
  StatusBadge,
} from '@/components/ui';

export function SupervisorVerificationQueuePage() {
  const navigate = useNavigate();
  const [date, setDate] = useState(() => localDate());
  const [site, setSite] = useState('');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState({});
  const [records, setRecords] = useState([]);
  const [sites, setSites] = useState([]);
  const [pendingDates, setPendingDates] = useState([]);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await callMethod('workforce_management.api.verification.get_daily_verification_queue', {
        date,
        site: site || undefined,
      });
      setSummary(res?.summary || {});
      setRecords(res?.records || []);
      setSites(res?.sites || []);
      setPendingDates(res?.pending_dates || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load verification queue');
    } finally {
      setLoading(false);
    }
  }, [date, site]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  // An employee can log two sites in a day, so the link names the exact log
  const openDay = (row) => {
    const log = row.daily_work_log?.name;
    navigate(
      `/supervisor/verification/${encodeURIComponent(row.employee)}/${date}${log ? `?log=${encodeURIComponent(log)}` : ''}`
    );
  };

  const otherDates = pendingDates.filter((d) => d.date !== date).slice(0, 6);

  const columns = [
    {
      key: 'employee_name',
      header: 'Employee',
      render: (row) => (
        <div className="flex items-center gap-3 min-w-[180px]">
          <EmployeeAvatar name={row.employee_name} role="Field Employee" size="sm" />
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 truncate">{row.employee_name}</p>
            <p className="text-xs font-mono-num tabular-nums text-slate-500 truncate">
              {row.employee_code} {row.trade_roles ? `• ${row.trade_roles}` : ''}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'site_name',
      header: 'Site & Attendance',
      render: (row) =>
        !row.site_name && row.attendance_status === 'Not Checked In' ? (
          <span className="text-slate-500">Not checked in</span>
        ) : (
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-800 whitespace-nowrap">{row.site_name}</p>
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <Badge
                tone={
                  row.attendance_status === 'Checked Out'
                    ? 'emerald'
                    : row.attendance_status === 'On Site'
                    ? 'indigo'
                    : 'slate'
                }
                dot
              >
                {row.attendance_status}
              </Badge>
              {row.working_hours > 0 && (
                <span className="text-xs font-mono-num tabular-nums text-slate-500">{row.working_hours}h</span>
              )}
            </div>
          </div>
        ),
    },
    {
      key: 'activity_count',
      header: 'Work & Photos',
      render: (row) => (
        <div className="text-xs font-mono-num tabular-nums text-slate-700 space-y-0.5 whitespace-nowrap">
          <p>{row.activity_count} {row.activity_count === 1 ? 'activity' : 'activities'}</p>
          <p className="text-slate-500">{row.photo_count} {row.photo_count === 1 ? 'photo' : 'photos'}</p>
        </div>
      ),
    },
    {
      key: 'total_material_cost',
      header: 'Material Spend',
      align: 'right',
      render: (row) => (
        <span className="font-mono-num tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
          {formatINR(row.total_material_cost)}
        </span>
      ),
    },
    {
      key: 'log_status',
      header: 'Status & Flags',
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status={row.log_status} />
          {row.day_verified ? (
            <Badge tone="emerald" dot>
              Day Verified
            </Badge>
          ) : null}
          {row.geofence_flagged ? (
            <Badge tone="amber" dot>
              Geofence
            </Badge>
          ) : null}
          {row.high_value_count > 0 ? (
            <Badge tone="rose" dot>
              High Value ({row.high_value_count})
            </Badge>
          ) : null}
        </div>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (row) => (
        <Button
          size="sm"
          variant={row.daily_work_log ? 'primary' : 'secondary'}
          className="whitespace-nowrap"
          iconRight={ChevronRight}
          onClick={() => openDay(row)}
        >
          {row.daily_work_log ? 'Review' : 'View'}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="page-title">Verification Queue</h1>
          <p className="text-sm text-slate-500 mt-1">
            Check the day's measurements, photos and bills before they count towards pay and invoices
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-40"
          />
          <Select value={site} onChange={(e) => setSite(e.target.value)} className="w-48">
            <option value="">All Project Sites</option>
            {sites.map((s) => (
              <option key={s.name} value={s.name}>
                {s.site_name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {otherDates.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
          <span className="text-sm font-medium text-amber-900 mr-1">Also waiting on other days</span>
          {otherDates.map((d) => (
            <Button key={d.date} size="sm" variant="secondary" onClick={() => setDate(d.date)}>
              {new Date(`${d.date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
              <span className="text-slate-500">{d.count}</span>
            </Button>
          ))}
        </div>
      )}

      {loading && records.length === 0 ? (
        <KpiCardSkeleton count={4} />
      ) : (
        <StatGroup>
          <StatCard
            label="Employees Logged"
            value={`${summary.employees_logged || 0} / ${summary.total_employees || 0}`}
            subtext={`${summary.verified_days || 0} verified`}
            icon={Users}
            tone="indigo"
            progressPct={
              summary.total_employees
                ? ((summary.verified_days || 0) / summary.total_employees) * 100
                : 0
            }
            progressLabel="Verified"
          />
          <StatCard
            label="Pending Reviews"
            value={summary.pending_reviews || 0}
            subtext="Awaiting day verification"
            icon={AlertTriangle}
            tone="amber"
          />
          <StatCard
            label="Total Photos"
            value={summary.total_photos || 0}
            subtext="Start, progress, end & bills"
            icon={Camera}
            tone="emerald"
          />
          <StatCard
            label="Material Spend"
            value={formatINR(summary.total_material_spend, 0)}
            subtext="Site stock + local purchases"
            icon={IndianRupee}
            tone="slate"
          />
        </StatGroup>
      )}

      <DataTable
        columns={columns}
        data={records}
        loading={loading}
        searchPlaceholder="Search employee or site..."
        searchKeys={['employee_name', 'employee_code', 'site_name', 'log_status']}
        emptyTitle="No employees found"
        emptyDescription="No active employees or work logs match the selected date and site filter."
        emptyIcon={ClipboardCheck}
      />
    </div>
  );
}
