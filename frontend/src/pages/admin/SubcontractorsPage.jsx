import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Briefcase, Plus, Pencil, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import {
  Badge,
  Button,
  DataTable,
  FormField,
  Input,
  Select,
  SlideOverDrawer,
  StatusBadge,
  Textarea,
} from '@/components/ui';

const EMPTY_FORM = {
  company_name: '',
  contact_person: '',
  mobile: '',
  email: '',
  gstin: '',
  bank_details: '',
  default_billing_basis: 'Daily',
  status: 'Active',
  notes: '',
};

export function SubcontractorsPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await callMethod('workforce_management.api.master_data.get_subcontractors');
      setRows(data || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return rows;
    return rows.filter((r) => r.status === statusFilter);
  }, [rows, statusFilter]);

  const openNew = () => {
    setForm(EMPTY_FORM);
    setDrawerOpen(true);
  };

  const openEdit = (row) => {
    setForm({ ...EMPTY_FORM, ...row });
    setDrawerOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.company_name.trim()) {
      toast.error('Company Name is required.');
      return;
    }
    setSaving(true);
    try {
      const method = form.name
        ? 'workforce_management.api.master_data.update_subcontractor'
        : 'workforce_management.api.master_data.create_subcontractor';
      await callMethod(method, { data: form });
      toast.success(form.name ? 'Subcontractor updated' : 'Subcontractor added');
      setDrawerOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row, e) => {
    e.stopPropagation();
    if (!window.confirm(`Delete subcontractor "${row.company_name}"?`)) return;
    try {
      await callMethod('workforce_management.api.master_data.delete_subcontractor', { name: row.name });
      toast.success('Subcontractor deleted');
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columns = [
    {
      key: 'company_name',
      header: 'Subcontractor Company',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">{r.company_name}</p>
          {r.gstin && <p className="text-xs text-slate-400 font-mono-num">{r.gstin}</p>}
        </div>
      ),
    },
    {
      key: 'contact_person',
      header: 'Contact',
      render: (r) => (
        <div>
          <p className="text-slate-800">{r.contact_person || '—'}</p>
          <p className="text-xs text-slate-400 font-mono-num">{r.mobile || r.email || ''}</p>
        </div>
      ),
    },
    {
      key: 'default_billing_basis',
      header: 'Billing Basis',
      render: (r) => <Badge tone="slate">{r.default_billing_basis || 'Daily'}</Badge>,
    },
    {
      key: 'active_headcount',
      header: 'Active Workers',
      align: 'right',
      render: (r) => (
        <span className="inline-flex items-center gap-1 font-mono-num tabular-nums text-xs font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">
          <Users className="h-3 w-3" />
          {r.active_headcount ?? 0}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => openEdit(r)} title="Edit">
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={(e) => handleDelete(r, e)}
            className="text-slate-400 hover:text-rose-600"
            title="Delete"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Subcontractors</h1>
          <p className="text-sm text-slate-500">
            Manage manpower vendor companies, GSTIN, payout bank/UPI details, and linked contract workers.
          </p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" />
          Add Subcontractor
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={filtered}
        loading={loading}
        searchPlaceholder="Search subcontractors by company, contact, mobile, or GSTIN..."
        searchKeys={['company_name', 'contact_person', 'mobile', 'gstin']}
        filters={[
          { label: 'All', value: 'all' },
          { label: 'Active', value: 'Active' },
          { label: 'Inactive', value: 'Inactive' },
        ]}
        activeFilter={statusFilter}
        onFilterChange={setStatusFilter}
        emptyIcon={Briefcase}
        emptyTitle="No subcontractors yet"
        emptyDescription="Add a manpower subcontractor company to link contract workers and aggregate company payouts."
        emptyActionLabel="Add Subcontractor"
        onEmptyAction={openNew}
        onRowClick={openEdit}
      />

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={form.name ? `Edit ${form.company_name}` : 'New Subcontractor'}
        subtitle="Manpower vendor profile and payout bank details"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawerOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave} loading={saving}>
              {form.name ? 'Save Changes' : 'Create Subcontractor'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Company Name" required>
              <Input
                value={form.company_name}
                onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                placeholder="Sri Balaji Manpower Services"
                disabled={Boolean(form.name)}
              />
            </FormField>
            <FormField label="Status" required>
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </Select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Contact Person">
              <Input
                value={form.contact_person}
                onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                placeholder="Suresh Reddy"
              />
            </FormField>
            <FormField label="Mobile">
              <Input
                mono
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                placeholder="+91 98765 43210"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Email">
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="accounts@balajimanpower.in"
              />
            </FormField>
            <FormField label="Default Billing Basis">
              <Select
                value={form.default_billing_basis}
                onChange={(e) => setForm({ ...form, default_billing_basis: e.target.value })}
              >
                <option value="Daily">Daily</option>
                <option value="Monthly">Monthly</option>
                <option value="Hourly">Hourly</option>
              </Select>
            </FormField>
          </div>

          <FormField label="GSTIN">
            <Input
              mono
              value={form.gstin}
              onChange={(e) => setForm({ ...form, gstin: e.target.value })}
              placeholder="29ABCDE1234F1Z5"
            />
          </FormField>

          <FormField label="Bank / UPI Details">
            <Textarea
              rows={3}
              value={form.bank_details}
              onChange={(e) => setForm({ ...form, bank_details: e.target.value })}
              placeholder="Account Name, Bank, A/C No., IFSC or UPI ID"
            />
          </FormField>

          <FormField label="Notes">
            <Textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Rate card terms, agreement notes..."
            />
          </FormField>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
