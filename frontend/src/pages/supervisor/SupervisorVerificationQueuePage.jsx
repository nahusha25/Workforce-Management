import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  ClipboardCheck,
  Camera,
  IndianRupee,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
} from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import {
  Badge,
  Button,
  DataTable,
  Input,
  Select,
  StatCard,
  StatusBadge,
} from '@/components/ui';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function SupervisorVerificationQueuePage() {
  const navigate = useNavigate();
  const [date, setDate] = useState(todayIso());
  const [site, setSite] = useState('');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState({});
  const [records, setRecords] = useState([]);
  const [sites, setSites] = useState([]);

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
    } catch (err) {
      toast.error(err.message || 'Failed to load verification queue');
    } finally {
      setLoading(false);
    }
  }, [date, site]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const columns = [
    {
      key: 'employee_name',
      label: 'Employee',
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.employee_name}</p>
          <p className="text-xs font-mono-num text-slate-500">
            {row.employee_code} {row.trade_roles ? `• ${row.trade_roles}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'site_name',
      label: 'Site & Attendance',
      render: (row) => (
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-800">{row.site_name || '—'}</p>
          <div className="flex items-center gap-1.5">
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
              <span className="text-xs font-mono-num text-slate-500">{row.working_hours}h</span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'activity_count',
      label: 'Work & Photos',
      render: (row) => (
        <div className="text-xs font-mono-num text-slate-700 space-y-0.5">
          <p>{row.activity_count} activities</p>
          <p className="text-slate-500">{row.photo_count} photos</p>
        </div>
      ),
    },
    {
      key: 'total_material_cost',
      label: 'Material Spend',
      render: (row) => (
        <span className="font-mono-num text-xs font-semibold text-slate-900">
          &#8377;{Number(row.total_material_cost || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      key: 'log_status',
      label: 'Status & Flags',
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
      label: '',
      className: 'text-right',
      render: (row) => (
        <Button
          size="sm"
          variant={row.daily_work_log ? 'primary' : 'secondary'}
          iconRight={ChevronRight}
          onClick={() => navigate(`/supervisor/verification/${encodeURIComponent(row.employee)}/${date}`)}
        >
          Review Day
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Supervisor Verification Queue</h1>
          <p className="text-sm text-slate-500">
            Review daily work logs, point-to-point measurements, progress photos, and material bills.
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

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Employees Logged"
          value={`${summary.employees_logged || 0} / ${summary.total_employees || 0}`}
          subtext={`${summary.verified_days || 0} day(s) verified`}
          icon={Users}
          tone="indigo"
        />
        <StatCard
          title="Pending Reviews"
          value={summary.pending_reviews || 0}
          subtext="Awaiting day verification"
          icon={AlertTriangle}
          tone="amber"
        />
        <StatCard
          title="Total Photos"
          value={summary.total_photos || 0}
          subtext="Start, progress, end & bills"
          icon={Camera}
          tone="emerald"
        />
        <StatCard
          title="Material Spend"
          value={`₹${Number(summary.total_material_spend || 0).toLocaleString('en-IN')}`}
          subtext="Site stock + local purchases"
          icon={IndianRupee}
          tone="slate"
        />
      </div>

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
