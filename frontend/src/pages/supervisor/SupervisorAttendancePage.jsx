import React, { useCallback, useEffect, useState } from 'react';
import {
  Users,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  ShieldAlert,
  LogOut,
} from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { localDate } from '@/lib/utils';
import {
  Badge,
  Button,
  DataTable,
  EmployeeAvatar,
  FormField,
  Input,
  KpiCardSkeleton,
  Lightbox,
  SlideOverDrawer,
  StatCard,
  Textarea,
} from '@/components/ui';

export function SupervisorAttendancePage() {
  const [date, setDate] = useState(() => localDate());
  const [filterMode, setFilterMode] = useState('all');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState({});
  const [records, setRecords] = useState([]);
  const [selected, setSelected] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [previewImage, setPreviewImage] = useState('');
  const [closing, setClosing] = useState(null); // open shift being closed for an employee
  const [closeTime, setCloseTime] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await callMethod('workforce_management.api.attendance.get_team_attendance', {
        date,
        filter_mode: filterMode,
      });
      setSummary(res?.summary || {});
      setRecords(res?.records || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load team attendance');
    } finally {
      setLoading(false);
    }
  }, [date, filterMode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openReviewDrawer = (row) => {
    setSelected(row);
    setRemarks(row.override_remarks || '');
  };

  const handleReview = async (action) => {
    if (!remarks.trim()) {
      toast.error('Supervisor remarks are mandatory.');
      return;
    }
    setSaving(true);
    try {
      await callMethod('workforce_management.api.attendance.review_geofence_exception', {
        attendance_name: selected.name,
        action,
        remarks: remarks.trim(),
      });
      toast.success(`Geofence exception ${action.toLowerCase()}.`);
      setSelected(null);
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to save review');
    } finally {
      setSaving(false);
    }
  };

  const openCloseShift = (row) => {
    setClosing(row);
    setCloseTime('');
    setRemarks('');
  };

  const handleCloseShift = async () => {
    if (!closeTime || !remarks.trim()) {
      toast.error('Enter the check-out time and a reason.');
      return;
    }
    setSaving(true);
    try {
      const res = await callMethod('workforce_management.api.attendance.close_open_shift', {
        attendance_name: closing.name,
        check_out_time: `${closeTime.replace('T', ' ')}:00`,
        remarks: remarks.trim(),
      });
      toast.success(`Shift closed at ${res.total_working_hours} hours.`);
      setClosing(null);
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Could not close the shift');
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    {
      key: 'employee_name',
      header: 'Employee',
      render: (row) => (
        <div className="flex items-center gap-3 min-w-[180px]">
          <EmployeeAvatar name={row.employee_name} role="Field Employee" size="sm" />
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 truncate">{row.employee_name}</p>
            <p className="text-xs font-mono-num tabular-nums text-slate-500 truncate">{row.employee_code}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'site_name',
      header: 'Site',
      render: (row) => <span className="text-slate-700 font-medium whitespace-nowrap">{row.site_name || row.site}</span>,
    },
    {
      key: 'check_in_time',
      header: 'Shift',
      render: (row) => (
        <div className="text-xs font-mono-num tabular-nums text-slate-600 whitespace-nowrap">
          <p>In: {row.check_in_time ? String(row.check_in_time).slice(11, 16) : '—'}</p>
          <p>Out: {row.check_out_time ? String(row.check_out_time).slice(11, 16) : 'Active'}</p>
        </div>
      ),
    },
    {
      key: 'check_in_distance_m',
      header: 'Distance / Radius',
      render: (row) => (
        <span
          className={`font-mono-num tabular-nums text-xs font-semibold whitespace-nowrap ${
            row.is_geofence_flagged ? 'text-amber-700' : 'text-emerald-700'
          }`}
        >
          {Math.round(row.check_in_distance_m || 0)}m / {Math.round(row.permitted_radius_m || 150)}m
        </span>
      ),
    },
    {
      key: 'override_status',
      header: 'Status',
      render: (row) => {
        if (!row.is_geofence_flagged) {
          return (
            <Badge tone="emerald" dot>
              Within Geofence
            </Badge>
          );
        }
        const tone =
          row.override_status === 'Approved'
            ? 'emerald'
            : row.override_status === 'Rejected'
              ? 'rose'
              : 'amber';
        return (
          <Badge tone={tone} dot>
            {row.override_status}
          </Badge>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center gap-2 whitespace-nowrap">
          {row.check_in_selfie && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPreviewImage(row.check_in_selfie);
              }}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              title="View Selfie"
            >
              <ImageIcon className="h-3.5 w-3.5" />
            </button>
          )}
          {row.is_geofence_flagged ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="whitespace-nowrap"
              onClick={(e) => {
                e.stopPropagation();
                openReviewDrawer(row);
              }}
            >
              Review
            </Button>
          ) : null}
          {!row.check_out_time && (
            <Button size="sm" variant="ghost" icon={LogOut} onClick={() => openCloseShift(row)}>
              Close shift
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="page-title">Team Attendance</h1>
          <p className="text-sm text-slate-500 mt-1">
            Who is on site, and the check-ins outside a boundary that need your decision
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Input
            type="date"
            aria-label="Date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-44"
          />
          <div className="inline-flex p-1 rounded-xl bg-slate-200/60">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-3.5 h-8 rounded-lg text-xs font-semibold cursor-pointer ${
                filterMode === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              All ({summary.total_present || 0})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('flagged')}
              className={`px-3.5 h-8 rounded-lg text-xs font-semibold cursor-pointer ${
                filterMode === 'flagged' ? 'bg-white text-amber-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              Flagged ({summary.flagged_count || 0})
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      {loading && records.length === 0 ? (
        <KpiCardSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Total Present"
            value={summary.total_present ?? 0}
            icon={Users}
            tone="indigo"
          />
          <StatCard
            label="Active On Site"
            value={summary.active_on_site ?? 0}
            icon={Clock}
            tone="emerald"
          />
          <StatCard
            label="Geofence Flagged"
            value={summary.flagged_count ?? 0}
            icon={AlertTriangle}
            tone="amber"
          />
          <StatCard
            label="Pending Review"
            value={summary.pending_review ?? 0}
            icon={ShieldAlert}
            tone="rose"
          />
        </div>
      )}

      {/* Table */}
      <DataTable
        columns={columns}
        data={records}
        loading={loading}
        searchPlaceholder="Search employee or site..."
        searchKeys={['employee_name', 'employee_code', 'site_name']}
        emptyTitle="No attendance records for this date"
        emptyDescription="Select another date or switch between All and Flagged."
      />

      {/* Supervisor Override Slide-Over Drawer */}
      <SlideOverDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Geofence Exception Review"
        description={selected ? `${selected.employee_name} (${selected.employee_code})` : ''}
      >
        {selected && (
          <div className="space-y-5">
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-amber-900">Recorded Check-In Distance</span>
                <span className="font-mono-num font-bold text-amber-800">
                  {Math.round(selected.check_in_distance_m || 0)}m / {Math.round(selected.permitted_radius_m || 150)}m
                </span>
              </div>
              <p className="text-amber-700 font-mono-num">
                GPS: {Number(selected.check_in_lat || 0).toFixed(6)}, {Number(selected.check_in_lng || 0).toFixed(6)}
              </p>
            </div>

            {selected.check_in_selfie && (
              <div>
                <p className="text-xs font-semibold text-slate-700 mb-2">Check-In Selfie</p>
                <img
                  src={selected.check_in_selfie}
                  alt="Check-in selfie"
                  className="w-full max-h-60 object-cover rounded-xl border border-slate-200"
                />
              </div>
            )}

            <FormField label="Supervisor Remarks" required hint="Mandatory reason for approving or rejecting this exception">
              <Textarea
                rows={4}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g. Verified with site engineer — parking gate is 200m outside main pin."
              />
            </FormField>

            <div className="flex items-center gap-3 pt-2">
              <Button
                type="button"
                loading={saving}
                icon={CheckCircle2}
                onClick={() => handleReview('Approved')}
                className="flex-1"
              >
                Approve
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={saving}
                onClick={() => handleReview('Rejected')}
                className="flex-1"
              >
                Reject
              </Button>
            </div>
          </div>
        )}
      </SlideOverDrawer>

      <SlideOverDrawer
        open={Boolean(closing)}
        onClose={() => setClosing(null)}
        title="Close shift"
        description={closing ? `${closing.employee_name} did not check out` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setClosing(null)}>
              Cancel
            </Button>
            <Button loading={saving} onClick={handleCloseShift}>
              Close shift
            </Button>
          </>
        }
      >
        {closing && (
          <div className="space-y-5">
            <p className="text-sm text-slate-600">
              Checked in at {closing.site_name || closing.site} on{' '}
              <span className="font-semibold text-slate-900 font-mono-num">
                {String(closing.check_in_time || '').slice(0, 16)}
              </span>
              . The hours you confirm here count towards pay.
            </p>
            <FormField label="Check-out time" required>
              <Input
                type="datetime-local"
                value={closeTime}
                min={String(closing.check_in_time || '').slice(0, 16).replace(' ', 'T')}
                onChange={(e) => setCloseTime(e.target.value)}
              />
            </FormField>
            <FormField label="Reason" required hint="Kept with the attendance record">
              <Textarea
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Phone battery died. Left site with the crew at 18:00."
              />
            </FormField>
          </div>
        )}
      </SlideOverDrawer>

      <Lightbox src={previewImage} alt="Check-in selfie" onClose={() => setPreviewImage('')} />
    </div>
  );
}
