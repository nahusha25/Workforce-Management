import React, { useCallback, useEffect, useState } from 'react';
import {
  Receipt,
  Plus,
  Send,
  IndianRupee,
  Printer,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { cn, formatINR, formatPeriod, localDate } from '@/lib/utils';
import {
  Card,
  Button,
  DataTable,
  FormField,
  Input,
  KpiCardSkeleton,
  Select,
  SlideOverDrawer,
  StatusBadge,
  Textarea,
  ConfirmDialog,
} from '@/components/ui';

const FLOW_TONES = {
  ready: { bar: 'bg-indigo-300', dot: 'bg-indigo-300' },
  waiting: { bar: 'bg-amber-400', dot: 'bg-amber-400' },
  collected: { bar: 'bg-emerald-500', dot: 'bg-emerald-500' },
};

/** Where the money is: work not billed yet, invoices waiting for payment, and cash received. */
function MoneyFlow({ summary, onInvoice, onShowOverdue }) {
  const steps = [
    {
      key: 'ready',
      label: 'Ready to invoice',
      value: Number(summary.unbilled_verified_work) || 0,
      note: 'Approved work, before GST',
      action: { label: 'Create an invoice', onClick: onInvoice },
    },
    {
      key: 'waiting',
      label: 'Waiting for payment',
      value: Number(summary.outstanding_balance) || 0,
      note: summary.overdue_count ? `${formatINR(summary.overdue_balance, 0)} is overdue` : 'Nothing overdue',
      action: summary.overdue_count ? { label: 'Show overdue', onClick: onShowOverdue } : null,
    },
    {
      key: 'collected',
      label: 'Collected',
      value: Number(summary.total_collected) || 0,
      note: `Of ${formatINR(summary.total_invoiced, 0)} invoiced`,
    },
  ];
  const total = steps.reduce((sum, step) => sum + step.value, 0);

  return (
    <Card className="p-5 sm:p-6 print:hidden">
      <div className="flex h-3 gap-1" aria-hidden="true">
        {total === 0 && <span className="flex-1 rounded-full bg-slate-100" />}
        {steps
          .filter((step) => step.value > 0)
          .map((step) => (
            <span
              key={step.key}
              className={cn('min-w-2 rounded-full animate-grow-x', FLOW_TONES[step.key].bar)}
              style={{ flexGrow: step.value, flexBasis: 0 }}
            />
          ))}
      </div>
      <dl className="mt-5 grid sm:grid-cols-3 gap-5 sm:gap-6">
        {steps.map((step) => (
          <div key={step.key}>
            <dt className="flex items-center gap-2 text-[13px] font-medium text-slate-600">
              <span className={cn('h-2.5 w-2.5 rounded-full', FLOW_TONES[step.key].dot)} />
              {step.label}
            </dt>
            <dd className="mt-2">
              <span
                className={cn(
                  'block text-2xl xl:text-3xl leading-none font-bold font-wide font-mono-num',
                  step.value ? 'text-slate-900' : 'text-slate-400'
                )}
              >
                {formatINR(step.value, 0)}
              </span>
              <span className="mt-2 flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                {step.note}
                {step.action && step.value > 0 && (
                  <button
                    type="button"
                    onClick={step.action.onClick}
                    className="py-1 text-[13px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                  >
                    {step.action.label}
                  </button>
                )}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

export function BillingPage() {
  const [invoices, setInvoices] = useState([]);
  const [summary, setSummary] = useState({});
  const [clients, setClients] = useState([]);
  const [projects, setProjects] = useState([]);
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');

  // Generate Drawer
  const [genOpen, setGenOpen] = useState(false);
  const [selClient, setSelClient] = useState('');
  const [selProject, setSelProject] = useState('');
  const [selSite, setSelSite] = useState('');
  const [billingStart, setBillingStart] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return localDate(d);
  });
  const [billingEnd, setBillingEnd] = useState(() => localDate());
  const [invNotes, setInvNotes] = useState('');
  const [previewData, setPreviewData] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [creating, setCreating] = useState(false);

  // Detail Drawer & Payment Modal
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailData, setDetailData] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payRef, setPayRef] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const invRes = await callMethod('workforce_management.api.billing.get_client_invoices');
      setInvoices(invRes?.invoices || []);
      setSummary(invRes?.summary || {});
    } catch (err) {
      toast.error(err.message || 'Failed to load invoices');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    Promise.all([
      callMethod('workforce_management.api.master_data.list_clients'),
      callMethod('workforce_management.api.master_data.list_projects'),
      callMethod('workforce_management.api.master_data.list_sites'),
    ])
      .then(([clientList, projectList, siteList]) => {
        setClients(clientList || []);
        setProjects(projectList || []);
        setSites(siteList || []);
      })
      .catch((err) => toast.error(err.message));
  }, [loadData]);

  // A preview only describes the selection it was made for
  useEffect(() => {
    setPreviewData(null);
  }, [selClient, selProject, selSite, billingStart, billingEnd]);

  const filteredProjects = projects.filter((p) => !selClient || p.client === selClient);
  const filteredSites = sites.filter((s) => !selProject || s.project === selProject);

  const handlePreview = async () => {
    if (!selClient || !selProject) {
      toast.error('Select a Client and Project first');
      return;
    }
    setPreviewLoading(true);
    try {
      const res = await callMethod('workforce_management.api.billing.preview_client_billing', {
        client: selClient,
        project: selProject,
        billing_start: billingStart,
        billing_end: billingEnd,
        project_site: selSite || null,
      });
      setPreviewData(res);
      if (!res?.items?.length) {
        toast.info('No unbilled verified work lines found in this period.');
      }
    } catch (err) {
      toast.error(err.message || 'Preview failed');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCreateInvoice = async () => {
    setCreating(true);
    try {
      const detail = await callMethod('workforce_management.api.billing.create_client_invoice', {
        payload: {
          client: selClient,
          project: selProject,
          project_site: selSite || null,
          billing_start: billingStart,
          billing_end: billingEnd,
          notes: invNotes,
        },
      });
      toast.success(`Draft Invoice ${detail.invoice.invoice_number} created`);
      setGenOpen(false);
      setPreviewData(null);
      setDetailData(detail);
      setDetailOpen(true);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to create invoice');
    } finally {
      setCreating(false);
    }
  };

  const openDetail = async (invName) => {
    try {
      const detail = await callMethod('workforce_management.api.billing.get_client_invoice_detail', {
        invoice_name: invName,
      });
      setDetailData(detail);
      setPayOpen(false);
      setDetailOpen(true);
    } catch (err) {
      toast.error(err.message || 'Failed to load invoice');
    }
  };

  const handleIssue = async () => {
    setActionLoading(true);
    try {
      const detail = await callMethod('workforce_management.api.billing.issue_client_invoice', {
        invoice_name: detailData.invoice.name,
      });
      setDetailData(detail);
      toast.success('Invoice issued');
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to issue invoice');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRecordPayment = async () => {
    setActionLoading(true);
    try {
      const detail = await callMethod('workforce_management.api.billing.record_invoice_payment', {
        invoice_name: detailData.invoice.name,
        amount: parseFloat(payAmount || 0),
        payment_reference: payRef,
      });
      setDetailData(detail);
      setPayOpen(false);
      setPayAmount('');
      setPayRef('');
      toast.success('Payment recorded');
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to record payment');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancelInvoice = async () => {
    setActionLoading(true);
    try {
      const detail = await callMethod('workforce_management.api.billing.cancel_client_invoice', {
        invoice_name: detailData.invoice.name,
      });
      setDetailData(detail);
      toast.success('Invoice cancelled & work lines released');
      loadData();
    } catch (err) {
      toast.error(err.message || 'Cancellation failed');
    } finally {
      setActionLoading(false);
      setConfirmCancel(false);
    }
  };

  const filteredInvoices =
    statusFilter === 'all'
      ? invoices
      : invoices.filter((i) => (statusFilter === 'overdue' ? i.is_overdue : i.status === statusFilter));

  const columns = [
    {
      key: 'invoice_number',
      header: 'Invoice #',
      render: (r) => (
        <span className="font-mono-num tabular-nums font-semibold text-indigo-600 whitespace-nowrap">{r.invoice_number}</span>
      ),
    },
    { key: 'client', header: 'Client' },
    { key: 'project', header: 'Project' },
    {
      key: 'period',
      header: 'Billing Period',
      render: (r) => (
        <span className="font-mono-num text-slate-600 whitespace-nowrap">
          {formatPeriod(r.billing_start, r.billing_end)}
        </span>
      ),
    },
    {
      key: 'grand_total',
      header: 'Grand Total',
      align: 'right',
      render: (r) => (
        <span className="font-mono-num tabular-nums font-semibold text-slate-900 whitespace-nowrap">
          {formatINR(r.grand_total)}
        </span>
      ),
    },
    {
      key: 'balance_due',
      header: 'Balance Due',
      align: 'right',
      render: (r) => (
        <span
          className={cn(
            'font-mono-num whitespace-nowrap',
            r.status !== 'Cancelled' && r.balance_due > 0 ? 'font-semibold text-amber-700' : 'text-slate-400'
          )}
        >
          {r.status === 'Cancelled' ? '—' : formatINR(r.balance_due)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <StatusBadge status={r.status} />
          {r.is_overdue && <StatusBadge status="Overdue" />}
        </div>
      ),
    },
  ];

  const inv = detailData?.invoice;
  const clientDet = detailData?.client_details || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="page-title">
            Client Billing
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Turn approved work into GST invoices and track what clients owe
          </p>
        </div>
        <Button
          onClick={() => {
            setPreviewData(null);
            setGenOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Generate Invoice
        </Button>
      </div>

      {/* KPIs */}
      {loading && invoices.length === 0 ? (
        <div className="print:hidden">
          <KpiCardSkeleton count={4} />
        </div>
      ) : (
        <MoneyFlow
          summary={summary}
          onInvoice={() => {
            setPreviewData(null);
            setGenOpen(true);
          }}
          onShowOverdue={() => setStatusFilter('overdue')}
        />
      )}

      {/* Invoices Table */}
      <div className="print:hidden">
        <DataTable
          columns={columns}
          data={filteredInvoices}
          loading={loading}
          searchPlaceholder="Search invoices by #, client, or project..."
          searchKeys={['invoice_number', 'client', 'project', 'status']}
          filters={[
            { label: 'All', value: 'all' },
            { label: 'Draft', value: 'Draft' },
            { label: 'Issued', value: 'Issued' },
            { label: 'Overdue', value: 'overdue' },
            { label: 'Partially Paid', value: 'Partially Paid' },
            { label: 'Paid', value: 'Paid' },
          ]}
          activeFilter={statusFilter}
          onFilterChange={setStatusFilter}
          onRowClick={(r) => openDetail(r.name)}
          emptyIcon={Receipt}
          emptyTitle="No client invoices yet"
          emptyDescription="Generate your first GST invoice from verified field measurements."
          emptyActionLabel="Generate Invoice"
          onEmptyAction={() => setGenOpen(true)}
        />
      </div>

      {/* Generate Invoice Drawer */}
      <SlideOverDrawer
        open={genOpen}
        onClose={() => setGenOpen(false)}
        title="Generate Client Invoice"
        subtitle="Select client, project, and period to pull unbilled verified work lines"
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setGenOpen(false)}>
              Cancel
            </Button>
            <Button variant="secondary" onClick={handlePreview} loading={previewLoading}>
              Preview Billable Work
            </Button>
            <Button
              onClick={handleCreateInvoice}
              loading={creating}
              disabled={!previewData?.items?.length}
            >
              Create Draft Invoice
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <FormField label="Client" required>
            <Select
              value={selClient}
              onChange={(e) => {
                setSelClient(e.target.value);
                setSelProject('');
                setSelSite('');
              }}
            >
              <option value="">Select Client...</option>
              {clients.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.client_name || c.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Project" required>
            <Select
              value={selProject}
              onChange={(e) => {
                setSelProject(e.target.value);
                setSelSite('');
              }}
            >
              <option value="">Select Project...</option>
              {filteredProjects.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.project_name || p.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Site (Optional)">
            <Select value={selSite} onChange={(e) => setSelSite(e.target.value)}>
              <option value="">All Project Sites</option>
              {filteredSites.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.site_name || s.name}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField label="Billing Start" required>
            <Input
              type="date"
              value={billingStart}
              onChange={(e) => setBillingStart(e.target.value)}
            />
          </FormField>
          <FormField label="Billing End" required>
            <Input
              type="date"
              value={billingEnd}
              onChange={(e) => setBillingEnd(e.target.value)}
            />
          </FormField>
        </div>

        <FormField label="Invoice Notes">
          <Textarea
            rows={2}
            value={invNotes}
            onChange={(e) => setInvNotes(e.target.value)}
            placeholder="PO reference or payment instructions..."
          />
        </FormField>

        {previewData?.items?.length > 0 && (
          <div className="space-y-3 pt-2">
            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="max-sm:hidden py-2 px-3">Work Order</th>
                    <th className="py-2 px-3">Activity</th>
                    <th className="py-2 px-3 text-right">Verified Qty</th>
                    <th className="py-2 px-3 text-right">Rate</th>
                    <th className="py-2 px-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewData.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="max-sm:hidden py-2.5 px-3 font-mono-num text-slate-700">{it.work_order}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">{it.description}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {it.verified_qty} {it.uom}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {formatINR(it.unit_rate)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                        {formatINR(it.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">Subtotal</span>
                <span className="font-mono-num font-medium">{formatINR(previewData.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">GST ({previewData.gst_rate}%)</span>
                <span className="font-mono-num font-medium">
                  {formatINR(previewData.gst_amount)}
                </span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-slate-200 text-sm font-bold text-indigo-700">
                <span>Grand Total</span>
                <span className="font-mono-num">{formatINR(previewData.grand_total)}</span>
              </div>
            </div>
          </div>
        )}
      </SlideOverDrawer>

      {/* Invoice Detail Drawer */}
      <SlideOverDrawer
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={inv ? `Tax Invoice · ${inv.invoice_number}` : 'Invoice'}
        subtitle={inv ? `${inv.client} · ${inv.project}` : ''}
        size="xl"
        footer={
          inv && (
            <div className="flex flex-wrap items-center justify-between w-full gap-2 print:hidden">
              <Button variant="secondary" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                Print / Save PDF
              </Button>
              <div className="flex items-center gap-2">
                {(inv.status === 'Draft' || inv.status === 'Issued') && Number(inv.amount_paid) === 0 && (
                  <Button variant="quietDanger" onClick={() => setConfirmCancel(true)}>
                    <XCircle className="h-4 w-4" />
                    Cancel Invoice
                  </Button>
                )}
                {inv.status === 'Draft' && (
                  <Button onClick={handleIssue} loading={actionLoading}>
                    <Send className="h-4 w-4" />
                    Issue Invoice
                  </Button>
                )}
                {(inv.status === 'Issued' || inv.status === 'Partially Paid') && (
                  <Button
                    onClick={() => {
                      setPayAmount(String(inv.balance_due || 0));
                      setPayOpen(true);
                    }}
                  >
                    <IndianRupee className="h-4 w-4" />
                    Record Payment
                  </Button>
                )}
              </div>
            </div>
          )
        }
      >
        {inv && (
          <div className="space-y-5">
            {/* Client & Invoice Meta */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div className="space-y-1">
                <p className="text-[11px] text-slate-400 font-semibold">
                  Bill To
                </p>
                <p className="text-sm font-bold text-slate-900">
                  {clientDet.client_name || inv.client}
                </p>
                {clientDet.tax_id && (
                  <p className="font-mono-num text-slate-700">GSTIN: {clientDet.tax_id}</p>
                )}
                {clientDet.billing_address && (
                  <p className="text-slate-600 whitespace-pre-line">{clientDet.billing_address}</p>
                )}
              </div>
              <div className="space-y-1 sm:text-right">
                <div className="sm:flex sm:justify-end">
                  <StatusBadge status={inv.status} />
                </div>
                <p className="font-mono-num text-slate-700 pt-1">
                  Invoice Date: {inv.invoice_date}
                </p>
                <p className="font-mono-num text-slate-700">Due Date: {inv.due_date || '-'}</p>
                <p className="font-mono-num text-slate-500">
                  Period: {formatPeriod(inv.billing_start, inv.billing_end)}
                </p>
              </div>
            </div>

            {/* Line Items */}
            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="max-sm:hidden py-2.5 px-3">Work Order</th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-right">Rate</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(inv.items || []).map((it) => (
                    <tr key={it.name}>
                      <td className="max-sm:hidden py-2.5 px-3 font-mono-num text-slate-600">{it.work_order}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">{it.description}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {it.verified_qty} {it.uom}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {formatINR(it.unit_rate)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                        {formatINR(it.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">Subtotal</span>
                <span className="font-mono-num font-medium">{formatINR(inv.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">GST ({inv.gst_rate}%)</span>
                <span className="font-mono-num font-medium">{formatINR(inv.gst_amount)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
                <span>Grand Total</span>
                <span className="font-mono-num">{formatINR(inv.grand_total)}</span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Amount Paid</span>
                <span className="font-mono-num font-medium">{formatINR(inv.amount_paid)}</span>
              </div>
              <div className="flex justify-between text-amber-700 font-semibold">
                <span>Balance Due</span>
                <span className="font-mono-num">{formatINR(inv.balance_due)}</span>
              </div>
            </div>

            {/* Record Payment Inline Panel */}
            {payOpen && (
              <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-3 print:hidden">
                <p className="text-xs font-semibold text-indigo-900">Record Client Payment</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <FormField label="Payment Amount (₹)" required>
                    <Input
                      type="number"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Payment Reference (NEFT / UPI / Cheque)">
                    <Input
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                      placeholder="UTR / Reference #"
                    />
                  </FormField>
                </div>
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setPayOpen(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" loading={actionLoading} onClick={handleRecordPayment}>
                    Confirm Payment
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </SlideOverDrawer>

      <ConfirmDialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={handleCancelInvoice}
        loading={actionLoading}
        title="Cancel this invoice?"
        description={`${inv?.invoice_number} will be cancelled and its work returned to unbilled, ready for a new invoice.`}
        confirmLabel="Cancel invoice"
      />

      {/* Print-Only Tax Invoice View */}
      {inv && (
        <div className="print-sheet hidden print:block p-8 bg-white text-slate-900">
          <div className="flex justify-between items-start border-b-2 border-slate-900 pb-4 mb-6">
            <div>
              <h1 className="page-title">TAX INVOICE</h1>
              <p className="text-sm text-slate-600 mt-1">Workforce Management</p>
            </div>
            <div className="text-right text-sm font-mono-num">
              <p className="font-bold text-lg">{inv.invoice_number}</p>
              <p>Date: {inv.invoice_date}</p>
              <p>Due: {inv.due_date || '-'}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6 mb-6 text-sm">
            <div>
              <p className="font-bold text-xs text-slate-500 mb-1">Billed To</p>
              <p className="font-bold">{clientDet.client_name || inv.client}</p>
              {clientDet.tax_id && <p className="font-mono-num">GSTIN: {clientDet.tax_id}</p>}
              {clientDet.billing_address && <p className="whitespace-pre-line">{clientDet.billing_address}</p>}
            </div>
            <div className="text-right">
              <p className="font-bold text-xs text-slate-500 mb-1">Project</p>
              <p className="font-semibold">{inv.project}</p>
              <p className="font-mono-num text-xs">
                Period: {inv.billing_start} to {inv.billing_end}
              </p>
            </div>
          </div>

          <table className="w-full border-collapse border border-slate-300 text-xs mb-6">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 p-2 text-left">Work Order</th>
                <th className="border border-slate-300 p-2 text-left">Description</th>
                <th className="border border-slate-300 p-2 text-right">Qty</th>
                <th className="border border-slate-300 p-2 text-right">Rate</th>
                <th className="border border-slate-300 p-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {(inv.items || []).map((it) => (
                <tr key={it.name}>
                  <td className="border border-slate-300 p-2 font-mono-num">{it.work_order}</td>
                  <td className="border border-slate-300 p-2">{it.description}</td>
                  <td className="border border-slate-300 p-2 text-right font-mono-num">
                    {it.verified_qty} {it.uom}
                  </td>
                  <td className="border border-slate-300 p-2 text-right font-mono-num">
                    {formatINR(it.unit_rate)}
                  </td>
                  <td className="border border-slate-300 p-2 text-right font-mono-num">
                    {formatINR(it.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="ml-auto w-72 text-sm space-y-1">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="font-mono-num">{formatINR(inv.subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span>GST ({inv.gst_rate}%)</span>
              <span className="font-mono-num">{formatINR(inv.gst_amount)}</span>
            </div>
            <div className="flex justify-between font-bold text-base border-t border-slate-900 pt-1">
              <span>Grand Total</span>
              <span className="font-mono-num">{formatINR(inv.grand_total)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
