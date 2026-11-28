import React, { useCallback, useEffect, useState } from 'react';
import {
  Wallet,
  Plus,
  CheckCircle2,
  Banknote,
  Download,
  IndianRupee,
  Receipt,
  Users,
  Edit3,
} from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { formatINR } from '@/lib/utils';
import {
  Button,
  Card,
  DataTable,
  EmployeeAvatar,
  FormField,
  Input,
  KpiCardSkeleton,
  Select,
  SlideOverDrawer,
  StatCard,
  StatusBadge,
  Textarea,
} from '@/components/ui';

export function PayrollPage() {
  const [runs, setRuns] = useState([]);
  const [summary, setSummary] = useState({});
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');

  // Generate Drawer
  const [genOpen, setGenOpen] = useState(false);
  const [periodStart, setPeriodStart] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [periodEnd, setPeriodEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [projectSite, setProjectSite] = useState('');
  const [notes, setNotes] = useState('');
  const [previewData, setPreviewData] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [creating, setCreating] = useState(false);

  // Detail Drawer
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailData, setDetailData] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Inline Adjustment
  const [editingPayslip, setEditingPayslip] = useState(null);
  const [adjBonus, setAdjBonus] = useState('0');
  const [adjDeductions, setAdjDeductions] = useState('0');
  const [adjRemarks, setAdjRemarks] = useState('');

  const loadRuns = useCallback(async () => {
    setLoading(true);
    try {
      const [res, siteList] = await Promise.all([
        callMethod('workforce_management.api.payroll.get_payroll_runs'),
        sites.length
          ? Promise.resolve(sites)
          : callMethod('workforce_management.api.master_data.list_sites'),
      ]);
      setRuns(res?.runs || []);
      setSummary(res?.summary || {});
      if (!sites.length && Array.isArray(siteList)) setSites(siteList);
    } catch (err) {
      toast.error(err.message || 'Failed to load payroll runs');
    } finally {
      setLoading(false);
    }
  }, [sites]);

  useEffect(() => {
    loadRuns();
  }, [loadRuns]);

  const handlePreview = async () => {
    setPreviewLoading(true);
    try {
      const res = await callMethod('workforce_management.api.payroll.preview_payroll_run', {
        period_start: periodStart,
        period_end: periodEnd,
        project_site: projectSite || null,
      });
      setPreviewData(res);
      if (!res?.employees?.length) {
        toast.info('No payable attendance or approved local purchases in this period.');
      }
    } catch (err) {
      toast.error(err.message || 'Preview failed');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCreateRun = async () => {
    setCreating(true);
    try {
      const detail = await callMethod('workforce_management.api.payroll.create_payroll_run', {
        period_start: periodStart,
        period_end: periodEnd,
        project_site: projectSite || null,
        notes,
      });
      toast.success(`Draft Payroll Run ${detail.run.name} created`);
      setGenOpen(false);
      setPreviewData(null);
      setDetailData(detail);
      setDetailOpen(true);
      loadRuns();
    } catch (err) {
      toast.error(err.message || 'Failed to create payroll run');
    } finally {
      setCreating(false);
    }
  };

  const openRunDetail = async (runName) => {
    try {
      const detail = await callMethod('workforce_management.api.payroll.get_payroll_run_detail', {
        run_name: runName,
      });
      setDetailData(detail);
      setEditingPayslip(null);
      setDetailOpen(true);
    } catch (err) {
      toast.error(err.message || 'Failed to load payroll details');
    }
  };

  const handleSaveAdjustment = async (payslipName) => {
    setActionLoading(true);
    try {
      const detail = await callMethod('workforce_management.api.payroll.update_payslip_adjustment', {
        payslip_name: payslipName,
        bonus: parseFloat(adjBonus || 0),
        deductions: parseFloat(adjDeductions || 0),
        remarks: adjRemarks,
      });
      setDetailData(detail);
      setEditingPayslip(null);
      toast.success('Payslip adjustment saved');
      loadRuns();
    } catch (err) {
      toast.error(err.message || 'Adjustment failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleApproveRun = async () => {
    if (!detailData?.run?.name) return;
    setActionLoading(true);
    try {
      const detail = await callMethod('workforce_management.api.payroll.approve_payroll_run', {
        run_name: detailData.run.name,
      });
      setDetailData(detail);
      toast.success('Payroll run approved');
      loadRuns();
    } catch (err) {
      toast.error(err.message || 'Approval failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleMarkPaid = async () => {
    if (!detailData?.run?.name) return;
    setActionLoading(true);
    try {
      const detail = await callMethod('workforce_management.api.payroll.mark_payroll_run_paid', {
        run_name: detailData.run.name,
      });
      setDetailData(detail);
      toast.success('Payroll run marked as Paid');
      loadRuns();
    } catch (err) {
      toast.error(err.message || 'Failed to mark as paid');
    } finally {
      setActionLoading(false);
    }
  };

  const handleExportCsv = async () => {
    if (!detailData?.run?.name) return;
    try {
      const res = await callMethod('workforce_management.api.payroll.export_payroll_csv', {
        run_name: detailData.run.name,
      });
      const blob = new Blob([res.csv_content], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || `${detailData.run.name}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('CSV exported');
    } catch (err) {
      toast.error(err.message || 'CSV export failed');
    }
  };

  const filteredRuns =
    statusFilter === 'all' ? runs : runs.filter((r) => r.status === statusFilter);

  const columns = [
    {
      key: 'name',
      header: 'Run ID',
      render: (r) => <span className="font-mono-num tabular-nums font-semibold text-indigo-600 whitespace-nowrap">{r.name}</span>,
    },
    {
      key: 'period',
      header: 'Period',
      render: (r) => (
        <span className="font-mono-num tabular-nums text-xs text-slate-700 whitespace-nowrap">
          {r.period_start} → {r.period_end}
        </span>
      ),
    },
    {
      key: 'project_site',
      header: 'Site',
      render: (r) => <span className="text-slate-600 whitespace-nowrap">{r.project_site || 'All Sites'}</span>,
    },
    {
      key: 'total_employees',
      header: 'Staff',
      align: 'right',
      render: (r) => <span className="font-mono-num tabular-nums">{r.total_employees}</span>,
    },
    {
      key: 'total_reimbursements',
      header: 'Reimbursements',
      align: 'right',
      render: (r) => (
        <span className="font-mono-num tabular-nums text-amber-700 whitespace-nowrap">{formatINR(r.total_reimbursements)}</span>
      ),
    },
    {
      key: 'net_payable',
      header: 'Net Payable',
      align: 'right',
      render: (r) => (
        <span className="font-mono-num tabular-nums font-semibold text-slate-900 whitespace-nowrap">{formatINR(r.net_payable)}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Workforce Payroll &amp; Reimbursements
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Calculate attendance wages, overtime (&gt;8 hrs @ 1× rate), and approved local purchase reimbursements
          </p>
        </div>
        <Button
          onClick={() => {
            setPreviewData(null);
            setGenOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Generate Payroll Run
        </Button>
      </div>

      {/* KPIs */}
      {loading && runs.length === 0 ? (
        <KpiCardSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Payroll Runs"
            value={summary.total_runs ?? 0}
            subtext="Total generated cycles"
            icon={Wallet}
            tone="indigo"
          />
          <StatCard
            label="Total Net Payable"
            value={formatINR(summary.total_net_payable)}
            subtext="Draft & Approved runs"
            icon={IndianRupee}
            tone="amber"
          />
          <StatCard
            label="Pending Reimbursements"
            value={formatINR(summary.pending_reimbursements)}
            subtext="Approved local purchases"
            icon={Receipt}
            tone="rose"
          />
          <StatCard
            label="Total Paid Out"
            value={formatINR(summary.total_paid_out)}
            subtext="Disbursed payroll runs"
            icon={Banknote}
            tone="emerald"
          />
        </div>
      )}

      {/* Runs Table */}
      <DataTable
        columns={columns}
        data={filteredRuns}
        loading={loading}
        searchPlaceholder="Search by Run ID or Site..."
        searchKeys={['name', 'project_site', 'status']}
        filters={[
          { label: 'All', value: 'all' },
          { label: 'Draft', value: 'Draft' },
          { label: 'Approved', value: 'Approved' },
          { label: 'Paid', value: 'Paid' },
        ]}
        activeFilter={statusFilter}
        onFilterChange={setStatusFilter}
        onRowClick={(r) => openRunDetail(r.name)}
        emptyIcon={Users}
        emptyTitle="No payroll runs yet"
        emptyDescription="Generate a payroll run to calculate attendance wages and local purchase reimbursements."
        emptyActionLabel="Generate Payroll Run"
        onEmptyAction={() => setGenOpen(true)}
      />

      {/* Generate Payroll Drawer */}
      <SlideOverDrawer
        open={genOpen}
        onClose={() => setGenOpen(false)}
        title="Generate Payroll Run"
        subtitle="Preview attendance wages, overtime, and local purchase reimbursements before creating"
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setGenOpen(false)}>
              Cancel
            </Button>
            <Button variant="secondary" onClick={handlePreview} loading={previewLoading}>
              Preview Payroll
            </Button>
            <Button
              onClick={handleCreateRun}
              loading={creating}
              disabled={!previewData?.employees?.length}
            >
              Create Draft Run
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <FormField label="Period Start" required>
            <Input
              type="date"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
            />
          </FormField>
          <FormField label="Period End" required>
            <Input type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
          </FormField>
          <FormField label="Project Site (Optional)">
            <Select value={projectSite} onChange={(e) => setProjectSite(e.target.value)}>
              <option value="">All Sites</option>
              {sites.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.site_name || s.name}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <FormField label="Run Notes">
          <Textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional cycle notes..."
          />
        </FormField>

        {previewData && (
          <div className="space-y-3 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <div className="text-xs text-slate-600">
                <span className="font-semibold text-slate-900 font-mono-num">
                  {previewData.totals?.total_employees || 0}
                </span>{' '}
                employees · Base:{' '}
                <span className="font-mono-num font-medium">
                  {formatINR(previewData.totals?.total_base_pay)}
                </span>{' '}
                · OT:{' '}
                <span className="font-mono-num font-medium">
                  {formatINR(previewData.totals?.total_overtime_pay)}
                </span>{' '}
                · Reimb:{' '}
                <span className="font-mono-num font-medium text-amber-700">
                  {formatINR(previewData.totals?.total_reimbursements)}
                </span>
              </div>
              <div className="text-sm font-bold text-indigo-700 font-mono-num">
                Net: {formatINR(previewData.totals?.net_payable)}
              </div>
            </div>

            {previewData.employees?.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                      <th className="py-2 px-3">Employee</th>
                      <th className="py-2 px-3">Basis</th>
                      <th className="py-2 px-3 text-right">Days</th>
                      <th className="py-2 px-3 text-right">OT Hrs</th>
                      <th className="py-2 px-3 text-right">Base Pay</th>
                      <th className="py-2 px-3 text-right">OT Pay</th>
                      <th className="py-2 px-3 text-right">Local Reimb.</th>
                      <th className="py-2 px-3 text-right">Net Pay</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewData.employees.map((emp) => (
                      <tr key={emp.employee}>
                        <td className="py-2.5 px-3 font-medium text-slate-900">
                          {emp.employee_name}
                          <div className="text-[11px] font-mono-num text-slate-400">
                            {emp.employee_code}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{emp.pay_basis}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num">{emp.days_worked}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num">
                          {emp.overtime_hours}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num">
                          {formatINR(emp.base_pay)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num">
                          {formatINR(emp.overtime_pay)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-amber-700">
                          {formatINR(emp.local_purchase_reimbursement)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900">
                          {formatINR(emp.net_pay)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </SlideOverDrawer>

      {/* Run Detail Drawer */}
      <SlideOverDrawer
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detailData?.run ? `Payroll Run · ${detailData.run.name}` : 'Payroll Run'}
        subtitle={
          detailData?.run
            ? `${detailData.run.period_start} to ${detailData.run.period_end} · ${
                detailData.run.project_site || 'All Sites'
              }`
            : ''
        }
        size="xl"
        footer={
          detailData?.run && (
            <div className="flex flex-wrap items-center justify-between w-full gap-2">
              <Button variant="secondary" onClick={handleExportCsv}>
                <Download className="h-4 w-4" />
                Export CSV
              </Button>
              <div className="flex items-center gap-2">
                {detailData.run.status === 'Draft' && (
                  <Button onClick={handleApproveRun} loading={actionLoading}>
                    <CheckCircle2 className="h-4 w-4" />
                    Approve Run
                  </Button>
                )}
                {detailData.run.status === 'Approved' && (
                  <Button onClick={handleMarkPaid} loading={actionLoading}>
                    <Banknote className="h-4 w-4" />
                    Mark Paid
                  </Button>
                )}
              </div>
            </div>
          )
        }
      >
        {detailData?.run && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-2.5">
                <StatusBadge status={detailData.run.status} />
                <span className="text-xs text-slate-600 font-mono-num">
                  {detailData.run.total_employees} Payslips
                </span>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-slate-500">Total Net Payable</p>
                <p className="text-lg font-bold text-slate-900 font-mono-num">
                  {formatINR(detailData.run.net_payable)}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {(detailData.payslips || []).map((ps) => {
                const isEditing = editingPayslip === ps.name;
                return (
                  <Card key={ps.name} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <EmployeeAvatar name={ps.employee_name} role="Field Employee" size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">{ps.employee_name}</p>
                          <p className="text-xs text-slate-500 font-mono-num tabular-nums truncate">
                            {ps.name} · {ps.pay_basis} @ {formatINR(ps.pay_rate)} · {ps.days_worked}d
                            ({ps.total_hours}h, OT {ps.overtime_hours}h)
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-bold text-indigo-700 font-mono-num">
                          {formatINR(ps.net_pay)}
                        </p>
                        {detailData.run.status === 'Draft' && !isEditing && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPayslip(ps.name);
                              setAdjBonus(String(ps.bonus || 0));
                              setAdjDeductions(String(ps.deductions || 0));
                              setAdjRemarks(ps.remarks || '');
                            }}
                            className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline mt-1 cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" /> Adjust
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs bg-slate-50 p-2.5 rounded-lg">
                      <div>
                        <span className="text-slate-400 block">Base Pay</span>
                        <span className="font-mono-num font-medium">{formatINR(ps.base_pay)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Overtime</span>
                        <span className="font-mono-num font-medium">
                          {formatINR(ps.overtime_pay)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Local Reimb.</span>
                        <span className="font-mono-num font-medium text-amber-700">
                          {formatINR(ps.local_purchase_reimbursement)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Bonus</span>
                        <span className="font-mono-num font-medium text-emerald-700">
                          +{formatINR(ps.bonus)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Deductions</span>
                        <span className="font-mono-num font-medium text-rose-700">
                          -{formatINR(ps.deductions)}
                        </span>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="pt-2 border-t border-slate-200 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <FormField label="Bonus (₹)">
                            <Input
                              type="number"
                              value={adjBonus}
                              onChange={(e) => setAdjBonus(e.target.value)}
                            />
                          </FormField>
                          <FormField label="Deductions (₹)">
                            <Input
                              type="number"
                              value={adjDeductions}
                              onChange={(e) => setAdjDeductions(e.target.value)}
                            />
                          </FormField>
                          <FormField label="Remarks">
                            <Input
                              value={adjRemarks}
                              onChange={(e) => setAdjRemarks(e.target.value)}
                              placeholder="Reason..."
                            />
                          </FormField>
                        </div>
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setEditingPayslip(null)}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            loading={actionLoading}
                            onClick={() => handleSaveAdjustment(ps.name)}
                          >
                            Save Adjustment
                          </Button>
                        </div>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}
