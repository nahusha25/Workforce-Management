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
  Building2,
  ChevronDown,
  ChevronUp,
  Printer,
  X,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { cn, formatINR, localDate } from '@/lib/utils';
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmployeeAvatar,
  EmptyState,
  FormField,
  Input,
  KpiCardSkeleton,
  Select,
  SlideOverDrawer,
  StatCard,
  StatusBadge,
  Textarea,
  ConfirmDialog,
} from '@/components/ui';

export function PayrollPage() {
  const [runs, setRuns] = useState([]);
  const [summary, setSummary] = useState({});
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('runs'); // 'runs' | 'subcontractors'
  const [statusFilter, setStatusFilter] = useState('all');

  // Subcontractor Payouts state
  const [subPayouts, setSubPayouts] = useState([]);
  const [subLoading, setSubLoading] = useState(false);
  const [expandedPayoutKey, setExpandedPayoutKey] = useState(null);
  const [payRefMap, setPayRefMap] = useState({});
  const [markingPaidKey, setMarkingPaidKey] = useState(null);
  const [statementPayout, setStatementPayout] = useState(null);

  // Generate Drawer
  const [genOpen, setGenOpen] = useState(false);
  const [periodStart, setPeriodStart] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return localDate(d);
  });
  const [periodEnd, setPeriodEnd] = useState(() => localDate());
  const [projectSite, setProjectSite] = useState('');
  const [notes, setNotes] = useState('');
  const [previewData, setPreviewData] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [creating, setCreating] = useState(false);

  // Detail Drawer
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailData, setDetailData] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [confirming, setConfirming] = useState(null); // 'discard' | 'paid'

  // Inline Adjustment
  const [editingPayslip, setEditingPayslip] = useState(null);
  const [adjBonus, setAdjBonus] = useState('0');
  const [adjDeductions, setAdjDeductions] = useState('0');
  const [adjRemarks, setAdjRemarks] = useState('');

  const loadRuns = useCallback(async () => {
    setLoading(true);
    try {
      const res = await callMethod('workforce_management.api.payroll.get_payroll_runs');
      setRuns(res?.runs || []);
      setSummary(res?.summary || {});
    } catch (err) {
      toast.error(err.message || 'Failed to load payroll runs');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSubcontractorPayouts = useCallback(async () => {
    setSubLoading(true);
    try {
      const data = await callMethod('workforce_management.api.payroll.get_subcontractor_payouts');
      setSubPayouts(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.message || 'Failed to load subcontractor payouts');
    } finally {
      setSubLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRuns();
    loadSubcontractorPayouts();
    callMethod('workforce_management.api.master_data.list_sites')
      .then((list) => setSites(list || []))
      .catch((err) => toast.error(err.message));
  }, [loadRuns, loadSubcontractorPayouts]);

  // A preview only describes the period and site it was made for
  useEffect(() => {
    setPreviewData(null);
  }, [periodStart, periodEnd, projectSite]);

  const handleMarkCompanyPaid = async (payout) => {
    const key = `${payout.payroll_run}::${payout.subcontractor}`;
    setMarkingPaidKey(key);
    try {
      await callMethod('workforce_management.api.payroll.mark_subcontractor_payout_paid', {
        payroll_run: payout.payroll_run,
        subcontractor: payout.subcontractor,
        payment_reference: payRefMap[key] || '',
      });
      toast.success(`Marked ${payout.company_details?.company_name || payout.subcontractor} as Paid`);
      loadSubcontractorPayouts();
      loadRuns();
    } catch (err) {
      toast.error(err.message || 'Failed to mark company paid');
    } finally {
      setMarkingPaidKey(null);
    }
  };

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
      loadSubcontractorPayouts();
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
      loadSubcontractorPayouts();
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
      loadSubcontractorPayouts();
    } catch (err) {
      toast.error(err.message || 'Failed to mark as paid');
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (confirming === 'paid') {
      await handleMarkPaid();
      setConfirming(null);
      return;
    }
    setActionLoading(true);
    try {
      await callMethod('workforce_management.api.payroll.discard_payroll_run', {
        run_name: detailData.run.name,
      });
      toast.success(`Draft ${detailData.run.name} discarded`);
      setDetailOpen(false);
      loadRuns();
      loadSubcontractorPayouts();
    } catch (err) {
      toast.error(err.message || 'Could not discard this run');
    } finally {
      setActionLoading(false);
      setConfirming(null);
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
          <h1 className="page-title">
            Payroll
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Wages from attendance, overtime past 8 hours at the normal rate, and approved local purchases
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
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <StatCard
            label="Payroll Runs"
            value={summary.total_runs ?? 0}
            subtext="Total generated cycles"
            icon={Wallet}
            tone="indigo"
          />
          <StatCard
            label="Total Net Payable"
            value={formatINR(summary.total_net_payable, 0)}
            subtext="Draft & Approved runs"
            icon={IndianRupee}
            tone="amber"
          />
          <StatCard
            label="Pending Reimbursements"
            value={formatINR(summary.pending_reimbursements, 0)}
            subtext="Approved local purchases"
            icon={Receipt}
            tone="rose"
          />
          <StatCard
            label="Total Paid Out"
            value={formatINR(summary.total_paid_out, 0)}
            subtext="Disbursed payroll runs"
            icon={Banknote}
            tone="emerald"
          />
        </div>
      )}

      {/* Top Tabs */}
      <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('runs')}
          className={cn(
            'px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
            activeTab === 'runs'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          Employee Payroll
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('subcontractors')}
          className={cn(
            'px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5',
            activeTab === 'subcontractors'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          <Building2 className="h-3.5 w-3.5" />
          Subcontractor Payouts
          {subPayouts.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-mono-num">
              {subPayouts.length}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'runs' ? (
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
      ) : (
        <div className="space-y-3">
          {subLoading ? (
            <Card className="p-8 text-center text-sm text-slate-500">Loading subcontractor payouts...</Card>
          ) : subPayouts.length === 0 ? (
            <Card className="p-6">
              <EmptyState
                icon={Building2}
                title="No subcontractor payouts yet"
                description="When Contract employees linked to a Subcontractor company are included in a payroll run, their aggregated company payout appears here."
              />
            </Card>
          ) : (
            subPayouts.map((payout) => {
              const key = `${payout.payroll_run}::${payout.subcontractor}`;
              const isExpanded = expandedPayoutKey === key;
              const comp = payout.company_details || {};
              return (
                <Card key={key} className="overflow-hidden">
                  <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div
                      className="flex items-start gap-3 cursor-pointer flex-1"
                      onClick={() => setExpandedPayoutKey(isExpanded ? null : key)}
                    >
                      <div className="h-10 w-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                        <Building2 className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-semibold text-slate-900">{comp.company_name || payout.subcontractor}</h3>
                          <StatusBadge status={payout.status} />
                          <Badge tone="indigo">{payout.payroll_run}</Badge>
                        </div>
                        <p className="text-xs text-slate-500 font-mono-num">
                          {payout.period_start} → {payout.period_end} · {payout.worker_count} worker
                          {payout.worker_count === 1 ? '' : 's'} · {payout.total_days} days · {payout.total_hours} hrs
                          (OT {payout.total_overtime_hours} hrs)
                        </p>
                        {comp.gstin && (
                          <p className="text-[11px] text-slate-400 font-mono-num">GSTIN: {comp.gstin}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <div className="text-right mr-2">
                        <p className="text-[11px] text-slate-400">Company Payable</p>
                        <p className="text-lg font-bold text-slate-900 font-mono-num">
                          {formatINR(payout.total_payable)}
                        </p>
                      </div>

                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setStatementPayout(payout)}
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Print Statement
                      </Button>

                      {payout.status === 'Approved' && (
                        <div className="flex items-center gap-2">
                          <Input
                            className="w-36 h-8 text-xs"
                            placeholder="UTR / Ref #"
                            value={payRefMap[key] || ''}
                            onChange={(e) => setPayRefMap((prev) => ({ ...prev, [key]: e.target.value }))}
                          />
                          <Button
                            size="sm"
                            loading={markingPaidKey === key}
                            onClick={() => handleMarkCompanyPaid(payout)}
                          >
                            <Banknote className="h-3.5 w-3.5" />
                            Mark Company Paid
                          </Button>
                        </div>
                      )}

                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => setExpandedPayoutKey(isExpanded ? null : key)}
                      >
                        {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </Button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-slate-200 bg-slate-50/70 p-4 space-y-3">
                      <div className="overflow-x-auto bg-white rounded-xl border border-slate-200">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                              <th className="py-2 px-3">Worker</th>
                              <th className="py-2 px-3">Basis / Rate</th>
                              <th className="py-2 px-3 text-right">Days</th>
                              <th className="py-2 px-3 text-right">Total Hrs (OT)</th>
                              <th className="py-2 px-3 text-right">Base Pay</th>
                              <th className="py-2 px-3 text-right">OT Pay</th>
                              <th className="py-2 px-3 text-right">Reimb.</th>
                              <th className="py-2 px-3 text-right">Net</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(payout.workers || []).map((w) => (
                              <tr key={w.name}>
                                <td className="py-2 px-3 font-medium text-slate-900">
                                  {w.employee_name}
                                  <span className="block text-[10px] font-mono-num text-slate-400">{w.name}</span>
                                </td>
                                <td className="py-2 px-3 font-mono-num text-slate-600">
                                  {w.pay_basis} @ {formatINR(w.pay_rate)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono-num">{w.days_worked}</td>
                                <td className="py-2 px-3 text-right font-mono-num">
                                  {w.total_hours}h ({w.overtime_hours}h)
                                </td>
                                <td className="py-2 px-3 text-right font-mono-num">{formatINR(w.base_pay)}</td>
                                <td className="py-2 px-3 text-right font-mono-num">{formatINR(w.overtime_pay)}</td>
                                <td className="py-2 px-3 text-right font-mono-num text-amber-700">
                                  {formatINR(w.local_purchase_reimbursement)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono-num font-semibold text-slate-900">
                                  {formatINR(w.net_pay)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="bg-slate-50 border-t border-slate-200 font-semibold">
                              <td colSpan={4} className="py-2 px-3 text-slate-700">
                                Company Subtotal ({payout.worker_count} workers)
                              </td>
                              <td className="py-2 px-3 text-right font-mono-num">{formatINR(payout.total_base_pay)}</td>
                              <td className="py-2 px-3 text-right font-mono-num">{formatINR(payout.total_overtime_pay)}</td>
                              <td className="py-2 px-3 text-right font-mono-num text-amber-700">
                                {formatINR(payout.total_reimbursements)}
                              </td>
                              <td className="py-2 px-3 text-right font-mono-num text-indigo-700">
                                {formatINR(payout.total_payable)}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                      {comp.bank_details && (
                        <p className="text-xs text-slate-600">
                          <span className="font-semibold">Bank / UPI:</span> {comp.bank_details}
                        </p>
                      )}
                    </div>
                  )}
                </Card>
              );
            })
          )}
        </div>
      )}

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
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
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
                  <Button variant="quietDanger" icon={Trash2} onClick={() => setConfirming('discard')}>
                    Discard draft
                  </Button>
                )}
                {detailData.run.status === 'Draft' && (
                  <Button onClick={handleApproveRun} loading={actionLoading}>
                    <CheckCircle2 className="h-4 w-4" />
                    Approve Run
                  </Button>
                )}
                {detailData.run.status === 'Approved' && (
                  <Button onClick={() => setConfirming('paid')}>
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

      <ConfirmDialog
        open={Boolean(confirming)}
        onClose={() => setConfirming(null)}
        onConfirm={handleConfirm}
        loading={actionLoading}
        variant={confirming === 'paid' ? 'primary' : 'danger'}
        title={confirming === 'paid' ? 'Mark this run as paid?' : 'Discard this draft?'}
        description={
          confirming === 'paid'
            ? `${formatINR(detailData?.run?.net_payable)} for ${detailData?.run?.total_employees} employees will be recorded as paid. This cannot be undone.`
            : 'Its payslips and adjustments are deleted. Attendance and approved purchases become available for a new run.'
        }
        confirmLabel={confirming === 'paid' ? 'Mark paid' : 'Discard draft'}
      />

      {/* Print Settlement Statement Modal */}
      {statementPayout && (
        <div className="print-sheet fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4 overflow-y-auto print:static print:block print:bg-white print:p-0">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-3xl w-full p-6 space-y-5 print:shadow-none print:border-0">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold text-indigo-600">
                  Subcontractor Settlement Statement
                </p>
                <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                  {statementPayout.company_details?.company_name || statementPayout.subcontractor}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Payroll Run: <span className="font-mono-num font-semibold">{statementPayout.payroll_run}</span> ·
                  Period:{' '}
                  <span className="font-mono-num">
                    {statementPayout.period_start} to {statementPayout.period_end}
                  </span>
                </p>
                {statementPayout.company_details?.gstin && (
                  <p className="text-xs text-slate-500 font-mono-num">
                    GSTIN: {statementPayout.company_details.gstin}
                  </p>
                )}
                {statementPayout.company_details?.contact_person && (
                  <p className="text-xs text-slate-500">
                    Attn: {statementPayout.company_details.contact_person}{' '}
                    {statementPayout.company_details.mobile ? `(${statementPayout.company_details.mobile})` : ''}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <Button size="sm" onClick={() => window.print()}>
                  <Printer className="h-3.5 w-3.5" />
                  Print / PDF
                </Button>
                <Button size="icon" variant="ghost" onClick={() => setStatementPayout(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2 px-3">Worker</th>
                    <th className="py-2 px-3 text-right">Days</th>
                    <th className="py-2 px-3 text-right">Hrs (OT)</th>
                    <th className="py-2 px-3 text-right">Base</th>
                    <th className="py-2 px-3 text-right">OT (1×)</th>
                    <th className="py-2 px-3 text-right">Reimb.</th>
                    <th className="py-2 px-3 text-right">Net Payable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(statementPayout.workers || []).map((w) => (
                    <tr key={w.name}>
                      <td className="py-2 px-3 font-medium text-slate-900">{w.employee_name}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{w.days_worked}</td>
                      <td className="py-2 px-3 text-right font-mono-num">
                        {w.total_hours}h ({w.overtime_hours}h)
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num">{formatINR(w.base_pay)}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{formatINR(w.overtime_pay)}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{formatINR(w.local_purchase_reimbursement)}</td>
                      <td className="py-2 px-3 text-right font-mono-num font-semibold">{formatINR(w.net_pay)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div className="text-xs text-slate-600 space-y-1">
                <p>
                  <span className="font-semibold">Status:</span> {statementPayout.status}
                </p>
                {statementPayout.company_details?.bank_details && (
                  <p>
                    <span className="font-semibold">Payout Bank / UPI:</span>{' '}
                    {statementPayout.company_details.bank_details}
                  </p>
                )}
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500">Total Amount Payable</p>
                <p className="text-2xl font-bold text-slate-900 font-mono-num">
                  {formatINR(statementPayout.total_payable)}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
