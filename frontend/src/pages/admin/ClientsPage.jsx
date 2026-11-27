import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Plus, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import {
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
  client_name: '',
  status: 'Active',
  contact_person: '',
  contact_email: '',
  contact_phone: '',
  tax_id: '',
  billing_address: '',
};

export function ClientsPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await callMethod('workforce_management.api.master_data.list_clients');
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
    if (!form.client_name.trim()) {
      toast.error('Client Name is required.');
      return;
    }
    setSaving(true);
    try {
      await callMethod('workforce_management.api.master_data.save_client', { data: form });
      toast.success(form.name ? 'Client updated' : 'Client created');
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
    if (!window.confirm(`Delete client "${row.client_name}"?`)) return;
    try {
      await callMethod('workforce_management.api.master_data.delete_client', { name: row.name });
      toast.success('Client deleted');
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columns = [
    {
      key: 'client_name',
      header: 'Client',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">{r.client_name}</p>
          {r.tax_id && <p className="text-xs text-slate-400 font-mono-num">{r.tax_id}</p>}
        </div>
      ),
    },
    {
      key: 'contact_person',
      header: 'Primary Contact',
      render: (r) => (
        <div>
          <p className="text-slate-800">{r.contact_person || '—'}</p>
          <p className="text-xs text-slate-400">{r.contact_email || ''}</p>
        </div>
      ),
    },
    {
      key: 'contact_phone',
      header: 'Phone',
      cellClassName: 'font-mono-num text-xs',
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
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Clients</h1>
          <p className="text-sm text-slate-500">Manage client companies, billing details, and active status.</p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" />
          Add Client
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={filtered}
        loading={loading}
        searchPlaceholder="Search clients by name, contact, or tax ID..."
        searchKeys={['client_name', 'contact_person', 'contact_email', 'tax_id']}
        filters={[
          { label: 'All', value: 'all' },
          { label: 'Active', value: 'Active' },
          { label: 'Inactive', value: 'Inactive' },
        ]}
        activeFilter={statusFilter}
        onFilterChange={setStatusFilter}
        emptyIcon={Building2}
        emptyTitle="No clients yet"
        emptyDescription="Add your first client company to start creating projects and work orders."
        emptyActionLabel="Add Client"
        onEmptyAction={openNew}
        onRowClick={openEdit}
      />

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={form.name ? `Edit ${form.client_name}` : 'New Client'}
        subtitle="Client company and billing profile"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawerOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave} loading={saving}>
              {form.name ? 'Save Changes' : 'Create Client'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Client Name" required>
              <Input
                value={form.client_name}
                onChange={(e) => setForm({ ...form, client_name: e.target.value })}
                placeholder="Acme Telecom Infra Ltd."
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
                placeholder="Rajesh Sharma"
              />
            </FormField>
            <FormField label="Contact Phone">
              <Input
                mono
                value={form.contact_phone}
                onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
                placeholder="+91 98765 43210"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Contact Email">
              <Input
                type="email"
                value={form.contact_email}
                onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                placeholder="billing@client.com"
              />
            </FormField>
            <FormField label="GSTIN / Tax ID">
              <Input
                mono
                value={form.tax_id}
                onChange={(e) => setForm({ ...form, tax_id: e.target.value })}
                placeholder="29ABCDE1234F1Z5"
              />
            </FormField>
          </div>

          <FormField label="Billing Address">
            <Textarea
              rows={3}
              value={form.billing_address}
              onChange={(e) => setForm({ ...form, billing_address: e.target.value })}
              placeholder="Street, City, State, PIN"
            />
          </FormField>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
