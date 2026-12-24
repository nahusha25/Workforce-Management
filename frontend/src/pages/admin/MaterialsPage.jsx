import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Package, Plus, Pencil, Trash2 } from 'lucide-react';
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
} from '@/components/ui';

const EMPTY_FORM = {
  material_code: '',
  material_name: '',
  category: '',
  uom: 'Pcs',
  standard_unit_cost: 0,
  status: 'Active',
};

export function MaterialsPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await callMethod('workforce_management.api.master_data.list_materials');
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
    if (!form.material_code.trim() || !form.material_name.trim() || !form.uom.trim()) {
      toast.error('Material Code, Name, and UOM are required.');
      return;
    }
    setSaving(true);
    try {
      await callMethod('workforce_management.api.master_data.save_material', {
        data: { ...form, standard_unit_cost: Number(form.standard_unit_cost || 0) },
      });
      toast.success(form.name ? 'Material updated' : 'Material created');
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
    if (!window.confirm(`Delete material "${row.material_name}"?`)) return;
    try {
      await callMethod('workforce_management.api.master_data.delete_material', { name: row.name });
      toast.success('Material deleted');
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columns = [
    {
      key: 'material_code',
      header: 'Code',
      render: (r) => <span className="font-mono-num text-xs font-semibold text-indigo-600">{r.material_code}</span>,
    },
    {
      key: 'material_name',
      mobile: 'title',
      header: 'Material Name',
      render: (r) => <span className="font-semibold text-slate-900">{r.material_name}</span>,
    },
    { key: 'category', header: 'Category' },
    {
      key: 'uom',
      header: 'UOM',
      cellClassName: 'font-mono-num text-xs',
    },
    {
      key: 'standard_unit_cost',
      header: 'Unit Cost',
      align: 'right',
      render: (r) => <span className="font-mono-num font-semibold text-slate-900">{formatCurrency(r.standard_unit_cost)}</span>,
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
          <h1 className="page-title">Materials Catalogue</h1>
          <p className="text-sm text-slate-500">Materials used on site and their standard cost.</p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" />
          Add Material
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={filtered}
        loading={loading}
        searchPlaceholder="Search materials by code, name, or category..."
        searchKeys={['material_code', 'material_name', 'category']}
        filters={[
          { label: 'All', value: 'all' },
          { label: 'Active', value: 'Active' },
          { label: 'Inactive', value: 'Inactive' },
        ]}
        activeFilter={statusFilter}
        onFilterChange={setStatusFilter}
        emptyIcon={Package}
        emptyTitle="No materials in catalogue"
        emptyDescription="Add consumable materials to track site stock and daily usage."
        emptyActionLabel="Add Material"
        onEmptyAction={openNew}
        onRowClick={openEdit}
      />

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={form.name ? `Edit ${form.material_code}` : 'New Material'}
        subtitle="Consumable catalogue item"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawerOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave} loading={saving}>
              {form.name ? 'Save Changes' : 'Add Material'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Material Code" required>
              <Input
                mono
                value={form.material_code}
                onChange={(e) => setForm({ ...form, material_code: e.target.value })}
                placeholder="MAT-CAT6-305"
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

          <FormField label="Material Name" required>
            <Input
              value={form.material_name}
              onChange={(e) => setForm({ ...form, material_name: e.target.value })}
              placeholder="CAT6 Armored Cable (305m Box)"
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Category">
              <Input
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="Cables / Hardware"
              />
            </FormField>
            <FormField label="Unit of Measure" required>
              <Input
                mono
                value={form.uom}
                onChange={(e) => setForm({ ...form, uom: e.target.value })}
                placeholder="Metre / Pcs / Box"
              />
            </FormField>
            <FormField label="Standard Unit Cost" required>
              <Input
                type="number"
                step="0.01"
                min="0"
                mono
                value={form.standard_unit_cost}
                onChange={(e) => setForm({ ...form, standard_unit_cost: e.target.value })}
              />
            </FormField>
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
