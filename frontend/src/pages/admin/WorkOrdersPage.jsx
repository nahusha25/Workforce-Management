import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ClipboardList, Plus, Pencil, Trash2 } from 'lucide-react';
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
  work_order_title: '',
  project: '',
  site: '',
  status: 'Open',
  billing_basis: 'Unit Rate',
  activity: '',
  target_quantity: 0,
  uom: '',
  start_date: '',
  due_date: '',
  notes: '',
};

export function WorkOrdersPage() {
  const [rows, setRows] = useState([]);
  const [projects, setProjects] = useState([]);
  const [sites, setSites] = useState([]);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [woData, projData, siteData, actData] = await Promise.all([
        callMethod('workforce_management.api.master_data.list_work_orders'),
        callMethod('workforce_management.api.master_data.list_projects'),
        callMethod('workforce_management.api.master_data.list_sites'),
        callMethod('workforce_management.api.master_data.list_activities'),
      ]);
      setRows(woData || []);
      setProjects(projData || []);
      setSites(siteData || []);
      setActivities(actData || []);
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
    setForm({
      ...EMPTY_FORM,
      project: projects[0]?.name || '',
      site: sites[0]?.name || '',
    });
    setDrawerOpen(true);
  };

  const openEdit = (row) => {
    setForm({ ...EMPTY_FORM, ...row });
    setDrawerOpen(true);
  };

  const handleActivityChange = (actName) => {
    const found = activities.find((a) => a.name === actName);
    setForm((prev) => ({
      ...prev,
      activity: actName,
      uom: found ? found.uom : prev.uom,
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.work_order_title.trim() || !form.project || !form.site) {
      toast.error('Title, Project, and Site are required.');
      return;
    }
    setSaving(true);
    try {
      await callMethod('workforce_management.api.master_data.save_work_order', {
        data: { ...form, target_quantity: Number(form.target_quantity || 0) },
      });
      toast.success(form.name ? 'Work Order updated' : 'Work Order created');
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
    if (!window.confirm(`Delete work order "${row.name}"?`)) return;
    try {
      await callMethod('workforce_management.api.master_data.delete_work_order', { name: row.name });
      toast.success('Work Order deleted');
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'WO #',
      render: (r) => <span className="font-mono-num text-xs font-semibold text-indigo-600">{r.name}</span>,
    },
    {
      key: 'work_order_title',
      mobile: 'title',
      header: 'Work Order',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">{r.work_order_title}</p>
          <p className="text-xs text-slate-400">
            {r.project} · {r.site}
          </p>
        </div>
      ),
    },
    { key: 'billing_basis', header: 'Billing Basis' },
    {
      key: 'target_quantity',
      header: 'Target Qty',
      align: 'right',
      render: (r) => (
        <span className="font-mono-num text-slate-800">
          {Number(r.target_quantity) > 0 ? `${r.target_quantity} ${r.uom || ''}` : 'No target'}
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
          <h1 className="page-title">Work Orders</h1>
          <p className="text-sm text-slate-500">Jobs at each site, with the quantity to reach.</p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" />
          Create Work Order
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={filtered}
        loading={loading}
        searchPlaceholder="Search work orders, projects, or sites..."
        searchKeys={['name', 'work_order_title', 'project', 'site']}
        filters={[
          { label: 'All', value: 'all' },
          { label: 'Open', value: 'Open' },
          { label: 'In Progress', value: 'In Progress' },
          { label: 'Completed', value: 'Completed' },
          { label: 'Draft', value: 'Draft' },
        ]}
        activeFilter={statusFilter}
        onFilterChange={setStatusFilter}
        emptyIcon={ClipboardList}
        emptyTitle="No work orders yet"
        emptyDescription="Create a work order for a project site to track field execution."
        emptyActionLabel="Create Work Order"
        onEmptyAction={openNew}
        onRowClick={openEdit}
      />

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={form.name ? `Edit ${form.name}` : 'New Work Order'}
        subtitle="Project site scope & target quantities"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawerOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave} loading={saving}>
              {form.name ? 'Save Changes' : 'Create Work Order'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <FormField label="Work Order Title" required>
            <Input
              value={form.work_order_title}
              onChange={(e) => setForm({ ...form, work_order_title: e.target.value })}
              placeholder="Sector 14 CCTV & Fiber Installation"
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Project" required>
              <Select value={form.project} onChange={(e) => setForm({ ...form, project: e.target.value })}>
                <option value="">Select project...</option>
                {projects.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.project_name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Project Site" required>
              <Select value={form.site} onChange={(e) => setForm({ ...form, site: e.target.value })}>
                <option value="">Select site...</option>
                {sites.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.site_name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Billing Basis" required>
              <Select
                value={form.billing_basis}
                onChange={(e) => setForm({ ...form, billing_basis: e.target.value })}
              >
                <option value="Unit Rate">Unit Rate</option>
                <option value="Fixed Lump Sum">Fixed Lump Sum</option>
                <option value="Time & Material">Time & Material</option>
              </Select>
            </FormField>
            <FormField label="Status" required>
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="Draft">Draft</option>
                <option value="Open">Open</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
                <option value="Cancelled">Cancelled</option>
              </Select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Primary Activity">
              <Select value={form.activity || ''} onChange={(e) => handleActivityChange(e.target.value)}>
                <option value="">Optional...</option>
                {activities.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.activity_name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Target Quantity">
              <Input
                type="number"
                step="0.01"
                mono
                value={form.target_quantity}
                onChange={(e) => setForm({ ...form, target_quantity: e.target.value })}
              />
            </FormField>
            <FormField label="UOM">
              <Input
                mono
                value={form.uom || ''}
                onChange={(e) => setForm({ ...form, uom: e.target.value })}
                placeholder="Metre"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Start Date">
              <Input
                type="date"
                mono
                value={form.start_date || ''}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
              />
            </FormField>
            <FormField label="Due Date">
              <Input
                type="date"
                mono
                value={form.due_date || ''}
                onChange={(e) => setForm({ ...form, due_date: e.target.value })}
              />
            </FormField>
          </div>

          <FormField label="Notes">
            <Textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Execution instructions..."
            />
          </FormField>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
