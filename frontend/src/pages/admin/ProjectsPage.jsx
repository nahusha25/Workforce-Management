import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FolderKanban, Plus, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { formatPeriod } from '@/lib/utils';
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
  project_name: '',
  client: '',
  status: 'In Progress',
  start_date: '',
  end_date: '',
  description: '',
};

export function ProjectsPage() {
  const [rows, setRows] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [projData, clientData] = await Promise.all([
        callMethod('workforce_management.api.master_data.list_projects'),
        callMethod('workforce_management.api.master_data.list_clients'),
      ]);
      setRows(projData || []);
      setClients(clientData || []);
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
    setForm({ ...EMPTY_FORM, client: clients[0]?.name || '' });
    setDrawerOpen(true);
  };

  const openEdit = (row) => {
    setForm({ ...EMPTY_FORM, ...row });
    setDrawerOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.project_name.trim() || !form.client) {
      toast.error('Project Name and Client are required.');
      return;
    }
    setSaving(true);
    try {
      await callMethod('workforce_management.api.master_data.save_project', { data: form });
      toast.success(form.name ? 'Project updated' : 'Project created');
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
    if (!window.confirm(`Delete project "${row.project_name}"?`)) return;
    try {
      await callMethod('workforce_management.api.master_data.delete_project', { name: row.name });
      toast.success('Project deleted');
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columns = [
    {
      key: 'project_name',
      header: 'Project',
      render: (r) => <span className="font-semibold text-slate-900">{r.project_name}</span>,
    },
    { key: 'client', header: 'Client' },
    {
      key: 'timeline',
      header: 'Timeline',
      render: (r) => (
        <span className="font-mono-num text-slate-600">{formatPeriod(r.start_date, r.end_date)}</span>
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
          <h1 className="page-title">Projects</h1>
          <p className="text-sm text-slate-500">Work agreed with each client, and where it stands.</p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" />
          Add Project
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={filtered}
        loading={loading}
        searchPlaceholder="Search projects or clients..."
        searchKeys={['project_name', 'client', 'status']}
        filters={[
          { label: 'All', value: 'all' },
          { label: 'In Progress', value: 'In Progress' },
          { label: 'Planned', value: 'Planned' },
          { label: 'Completed', value: 'Completed' },
          { label: 'On Hold', value: 'On Hold' },
        ]}
        activeFilter={statusFilter}
        onFilterChange={setStatusFilter}
        emptyIcon={FolderKanban}
        emptyTitle="No projects yet"
        emptyDescription="Create a project linked to an active client."
        emptyActionLabel="Add Project"
        onEmptyAction={openNew}
        onRowClick={openEdit}
      />

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={form.name ? `Edit ${form.project_name}` : 'New Project'}
        subtitle="Project scope and schedule"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawerOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave} loading={saving}>
              {form.name ? 'Save Changes' : 'Create Project'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <FormField label="Project Name" required>
            <Input
              value={form.project_name}
              onChange={(e) => setForm({ ...form, project_name: e.target.value })}
              placeholder="Metro Fiber Backbone Phase II"
              disabled={Boolean(form.name)}
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Client" required>
              <Select value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })}>
                <option value="">Select client...</option>
                {clients.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.client_name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Status" required>
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="Planned">Planned</option>
                <option value="In Progress">In Progress</option>
                <option value="On Hold">On Hold</option>
                <option value="Completed">Completed</option>
                <option value="Cancelled">Cancelled</option>
              </Select>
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
            <FormField label="End Date">
              <Input
                type="date"
                mono
                value={form.end_date || ''}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
              />
            </FormField>
          </div>

          <FormField label="Description">
            <Textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Scope of work and deliverables..."
            />
          </FormField>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
