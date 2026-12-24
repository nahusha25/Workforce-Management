import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Wrench, Plus, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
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
  activity_name: '',
  category: '',
  uom: 'Metre',
  standard_rate: 0,
  status: 'Active',
  description: '',
};

export function ActivitiesPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await callMethod('workforce_management.api.master_data.list_activities');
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
    if (!form.activity_name.trim() || !form.uom.trim()) {
      toast.error('Activity Name and Unit of Measure are required.');
      return;
    }
    setSaving(true);
    try {
      await callMethod('workforce_management.api.master_data.save_activity', {
        data: { ...form, standard_rate: Number(form.standard_rate || 0) },
      });
      toast.success(form.name ? 'Activity updated' : 'Activity created');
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
    if (!window.confirm(`Delete activity "${row.activity_name}"?`)) return;
    try {
      await callMethod('workforce_management.api.master_data.delete_activity', { name: row.name });
      toast.success('Activity deleted');
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columns = [
    {
      key: 'activity_name',
      header: 'Activity',
      render: (r) => <span className="font-semibold text-slate-900">{r.activity_name}</span>,
    },
    { key: 'category', header: 'Category' },
    {
      key: 'uom',
      header: 'UOM',
      cellClassName: 'font-mono-num text-xs',
    },
    {
      key: 'standard_rate',
      header: 'Standard Rate',
      align: 'right',
      render: (r) => <span className="font-mono-num font-semibold text-slate-900">{formatCurrency(r.standard_rate)}</span>,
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
          <Button variant="ghost" size="icon" onClick={() => openEdit(r)} title="Edit" aria-label="Edit">
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={(e) => handleDelete(r, e)}
            className="text-slate-400 hover:text-rose-600"
            title="Delete"
            aria-label="Delete"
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
          <h1 className="page-title">Activities & Rates</h1>
          <p className="text-sm text-slate-500">The work you bill for, and the rate for each unit.</p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" />
          Add Activity
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={filtered}
        loading={loading}
        searchPlaceholder="Search activities or categories..."
        searchKeys={['activity_name', 'category', 'uom']}
        filters={[
          { label: 'All', value: 'all' },
          { label: 'Active', value: 'Active' },
          { label: 'Inactive', value: 'Inactive' },
        ]}
        activeFilter={statusFilter}
        onFilterChange={setStatusFilter}
        emptyIcon={Wrench}
        emptyTitle="No activities defined"
        emptyDescription="Add billable activities like Cable Laying or Camera Mounting with standard rates."
        emptyActionLabel="Add Activity"
        onEmptyAction={openNew}
        onRowClick={openEdit}
      />

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={form.name ? `Edit ${form.activity_name}` : 'New Activity & Rate'}
        subtitle="Billable work item configuration"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawerOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave} loading={saving}>
              {form.name ? 'Save Changes' : 'Create Activity'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Activity Name" required>
              <Input
                value={form.activity_name}
                onChange={(e) => setForm({ ...form, activity_name: e.target.value })}
                placeholder="OFC Cable Laying"
                disabled={Boolean(form.name)}
              />
            </FormField>
            <FormField label="Category">
              <Input
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="Cabling / Surveillance / Civil"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Unit of Measure" required>
              <Input
                mono
                value={form.uom}
                onChange={(e) => setForm({ ...form, uom: e.target.value })}
                placeholder="Metre / Pcs / Sq.m"
              />
            </FormField>
            <FormField label="Standard Rate" required>
              <Input
                type="number"
                step="0.01"
                min="0"
                mono
                value={form.standard_rate}
                onChange={(e) => setForm({ ...form, standard_rate: e.target.value })}
              />
            </FormField>
            <FormField label="Status" required>
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </Select>
            </FormField>
          </div>

          <FormField label="Description">
            <Textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Specification or rate notes..."
            />
          </FormField>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
