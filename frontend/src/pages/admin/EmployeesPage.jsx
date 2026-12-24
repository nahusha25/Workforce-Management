import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Users, Plus, Pencil, Trash2, Check } from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { cn, formatINR } from '@/lib/utils';
import {
  Button,
  DataTable,
  EmployeeAvatar,
  FormField,
  Input,
  Select,
  SlideOverDrawer,
  StatusBadge,
} from '@/components/ui';

const EMPTY_FORM = {
  employee_code: '',
  full_name: '',
  mobile_number: '',
  email: '',
  password: '',
  user: '',
  system_role: 'Field Employee',
  classification: 'Regular',
  subcontractor: '',
  trade_roles: '',
  pay_basis: 'Daily',
  pay_rate: 0,
  supervisor: '',
  status: 'Active',
  assigned_sites: [],
};

export function EmployeesPage() {
  const [rows, setRows] = useState([]);
  const [sites, setSites] = useState([]);
  const [users, setUsers] = useState([]);
  const [subcontractors, setSubcontractors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [empData, siteData, userData, scData] = await Promise.all([
        callMethod('workforce_management.api.master_data.list_employees'),
        callMethod('workforce_management.api.master_data.list_sites'),
        callMethod('workforce_management.api.master_data.list_supervisor_users'),
        callMethod('workforce_management.api.master_data.get_subcontractors', { status: 'Active' }),
      ]);
      setRows(empData || []);
      setSites(siteData || []);
      setUsers(userData || []);
      setSubcontractors(scData || []);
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
    if (filter === 'all') return rows;
    if (filter === 'Active' || filter === 'Inactive') return rows.filter((r) => r.status === filter);
    return rows.filter((r) => r.classification === filter);
  }, [rows, filter]);

  const openNew = () => {
    setForm(EMPTY_FORM);
    setDrawerOpen(true);
  };

  const openEdit = (row) => {
    setForm({
      ...EMPTY_FORM,
      ...row,
      password: '',
      assigned_sites: (row.assigned_sites || []).map((s) => (typeof s === 'string' ? s : s.site)),
    });
    setDrawerOpen(true);
  };

  const toggleSite = (siteName) => {
    setForm((prev) => {
      const exists = prev.assigned_sites.includes(siteName);
      return {
        ...prev,
        assigned_sites: exists
          ? prev.assigned_sites.filter((s) => s !== siteName)
          : [...prev.assigned_sites, siteName],
      };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.employee_code.trim() || !form.full_name.trim() || !form.mobile_number.trim()) {
      toast.error('Employee Code, Full Name, and Mobile Number are required.');
      return;
    }
    setSaving(true);
    try {
      await callMethod('workforce_management.api.master_data.save_employee', {
        data: {
          ...form,
          pay_rate: Number(form.pay_rate || 0),
          assigned_sites: form.assigned_sites.map((site) => ({ site })),
        },
      });
      toast.success(form.name ? 'Employee updated' : 'Employee onboarded');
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
    if (
      !window.confirm(
        `Permanently delete employee "${row.full_name}" (${row.employee_code})? This will permanently delete their account and login access.`
      )
    )
      return;
    try {
      await callMethod('workforce_management.api.master_data.delete_employee', { name: row.name });
      toast.success('Employee removed');
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columns = [
    {
      key: 'employee_code',
      header: 'Code',
      render: (r) => (
        <span className="font-mono-num tabular-nums text-xs font-semibold text-indigo-600 whitespace-nowrap">
          {r.employee_code}
        </span>
      ),
    },
    {
      key: 'full_name',
      mobile: 'title',
      header: 'Employee',
      render: (r) => (
        <div className="flex items-center gap-3 min-w-[180px]">
          <EmployeeAvatar name={r.full_name} role={r.system_role} size="sm" />
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 truncate">{r.full_name}</p>
            <p className="text-xs text-slate-400 font-mono-num tabular-nums truncate">{r.mobile_number}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'system_role',
      header: 'Role & Type',
      render: (r) => (
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-medium text-slate-800">{r.system_role}</span>
            <span className="text-slate-500">{r.classification}</span>
          </div>
          {r.classification === 'Contract' && r.subcontractor_name && (
            <span className="inline-block text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
              Contract · {r.subcontractor_name}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'pay_rate',
      header: 'Pay Rate',
      align: 'right',
      render: (r) => (
        <span className="font-mono-num tabular-nums text-xs font-semibold text-slate-800 whitespace-nowrap">
          {formatINR(r.pay_rate)} <span className="text-slate-400 font-normal">/ {r.pay_basis}</span>
        </span>
      ),
    },
    {
      key: 'assigned_sites',
      header: 'Assigned Sites',
      render: (r) => (
        <span className="font-mono-num text-xs text-slate-600">
          {(r.assigned_sites || []).length} site{(r.assigned_sites || []).length === 1 ? '' : 's'}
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
          <h1 className="page-title">Employees</h1>
          <p className="text-sm text-slate-500">
            Everyone on the crew, with their role, pay and sites.
          </p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" />
          Onboard Employee
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={filtered}
        loading={loading}
        searchPlaceholder="Search by code, name, mobile, or trade role..."
        searchKeys={['employee_code', 'full_name', 'mobile_number', 'trade_roles', 'system_role']}
        filters={[
          { label: 'All', value: 'all' },
          { label: 'Active', value: 'Active' },
          { label: 'Regular', value: 'Regular' },
          { label: 'Contract', value: 'Contract' },
          { label: 'Inactive', value: 'Inactive' },
        ]}
        activeFilter={filter}
        onFilterChange={setFilter}
        emptyIcon={Users}
        emptyTitle="No employees onboarded"
        emptyDescription="Onboard your first employee with role, pay rate, and assigned project sites."
        emptyActionLabel="Onboard Employee"
        onEmptyAction={openNew}
        onRowClick={openEdit}
      />

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={form.name ? `Edit ${form.full_name}` : 'Onboard Employee'}
        subtitle="Employee profile, role, compensation, and site access"
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawerOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave} loading={saving}>
              {form.name ? 'Save Changes' : 'Onboard Employee'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Employee Code" required>
              <Input
                mono
                value={form.employee_code}
                onChange={(e) => setForm({ ...form, employee_code: e.target.value })}
                placeholder="EMP-001"
                disabled={Boolean(form.name)}
              />
            </FormField>
            <FormField label="Full Name" required className="sm:col-span-2">
              <Input
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="Arjun Verma"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Mobile Number" required>
              <Input
                mono
                value={form.mobile_number}
                onChange={(e) => setForm({ ...form, mobile_number: e.target.value })}
                placeholder="+91 98765 00001"
              />
            </FormField>
            <FormField label="Email">
              <Input
                type="email"
                value={form.email || ''}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="arjun@company.com"
              />
            </FormField>
          </div>

          <FormField
            label="Initial / Reset Password (Optional)"
            hint="Set or update password for Email + Password login (leave blank to keep existing)"
          >
            <Input
              type="password"
              value={form.password || ''}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="••••••••"
              autoComplete="new-password"
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="System Role" required>
              <Select value={form.system_role} onChange={(e) => setForm({ ...form, system_role: e.target.value })}>
                <option value="Field Employee">Field Employee</option>
                <option value="Supervisor">Supervisor</option>
                <option value="Director">Director</option>
                <option value="Administrator">Administrator</option>
              </Select>
            </FormField>
            <FormField label="Classification" required>
              <Select
                value={form.classification}
                onChange={(e) => {
                  const next = e.target.value;
                  setForm({
                    ...form,
                    classification: next,
                    subcontractor: next === 'Contract' ? form.subcontractor : '',
                  });
                }}
              >
                <option value="Regular">Regular</option>
                <option value="Contract">Contract</option>
              </Select>
            </FormField>
            <FormField label="Status" required>
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </Select>
            </FormField>
          </div>

          {form.classification === 'Contract' && (
            <FormField
              label="Subcontractor Company"
              hint="If linked, payroll aggregates into this vendor company's payout instead of an individual payout."
            >
              <Select
                value={form.subcontractor || ''}
                onChange={(e) => setForm({ ...form, subcontractor: e.target.value })}
              >
                <option value="">Direct / Individual Contract</option>
                {subcontractors.map((sc) => (
                  <option key={sc.name} value={sc.name}>
                    {sc.company_name}
                  </option>
                ))}
              </Select>
            </FormField>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Trade Roles" hint="Comma-separated (e.g. Technician, Electrician)">
              <Input
                value={form.trade_roles || ''}
                onChange={(e) => setForm({ ...form, trade_roles: e.target.value })}
                placeholder="Technician, Fiber Splicer"
              />
            </FormField>
            <FormField label="Linked System User">
              <Select value={form.user || ''} onChange={(e) => setForm({ ...form, user: e.target.value })}>
                <option value="">Not linked</option>
                {users.map((u) => (
                  <option key={u.name} value={u.name}>
                    {u.full_name || u.name} ({u.name})
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Pay Basis" required>
              <Select value={form.pay_basis} onChange={(e) => setForm({ ...form, pay_basis: e.target.value })}>
                <option value="Hourly">Hourly</option>
                <option value="Daily">Daily</option>
                <option value="Monthly">Monthly</option>
              </Select>
            </FormField>
            <FormField label="Pay Rate" required>
              <Input
                type="number"
                step="0.01"
                min="0"
                mono
                value={form.pay_rate}
                onChange={(e) => setForm({ ...form, pay_rate: e.target.value })}
              />
            </FormField>
            <FormField label="Reporting Supervisor">
              <Select
                value={form.supervisor || ''}
                onChange={(e) => setForm({ ...form, supervisor: e.target.value })}
              >
                <option value="">None</option>
                {rows
                  .filter((r) => r.name !== form.name)
                  .map((r) => (
                    <option key={r.name} value={r.name}>
                      {r.full_name} ({r.employee_code})
                    </option>
                  ))}
              </Select>
            </FormField>
          </div>

          {/* Multi-site assignment pills */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <label className="block text-xs font-semibold text-slate-700">
              Assigned Project Sites ({form.assigned_sites.length} selected)
            </label>
            {sites.length === 0 ? (
              <p className="text-xs text-slate-400">No project sites created yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {sites.map((s) => {
                  const selected = form.assigned_sites.includes(s.name);
                  return (
                    <button
                      key={s.name}
                      type="button"
                      onClick={() => toggleSite(s.name)}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer',
                        selected
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      )}
                    >
                      {selected && <Check className="h-3.5 w-3.5" />}
                      {s.site_name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
