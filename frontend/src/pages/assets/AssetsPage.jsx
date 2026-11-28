import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Hammer,
  History,
  Pencil,
  Plus,
  RotateCcw,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { formatINR } from '@/lib/utils';
import {
  Badge,
  Button,
  Card,
  CardListSkeleton,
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

const CATEGORIES = [
  'Power Tool',
  'Testing Equipment',
  'Heavy Machinery',
  'Safety Gear',
  'Vehicle',
  'Other',
];

const CONDITIONS = ['New', 'Good', 'Fair', 'Needs Repair', 'Damaged', 'Unusable'];

const EMPTY_ASSET_FORM = {
  asset_code: '',
  asset_name: '',
  category: 'Power Tool',
  serial_number: '',
  manufacturer: '',
  model_name: '',
  purchase_date: '',
  purchase_cost: '',
  warranty_expiry: '',
  current_site: '',
  condition: 'New',
  asset_photo: '',
  notes: '',
};

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function AssetsPage() {
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState({ total: 0, available: 0, assigned: 0, maintenance_or_damaged: 0 });
  const [assets, setAssets] = useState([]);
  const [sites, setSites] = useState([]);
  const [employees, setEmployees] = useState([]);

  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [siteFilter, setSiteFilter] = useState('');

  // Drawers
  const [assetDrawerOpen, setAssetDrawerOpen] = useState(false);
  const [assetForm, setAssetForm] = useState(EMPTY_ASSET_FORM);

  const [issueOpen, setIssueOpen] = useState(false);
  const [issueForm, setIssueForm] = useState({ asset: null, employee: '', site: '', condition: 'Good', remarks: '' });

  const [returnOpen, setReturnOpen] = useState(false);
  const [returnForm, setReturnForm] = useState({ asset: null, condition: 'Good', site: '__WAREHOUSE__', remarks: '', photo: '' });

  const [actionOpen, setActionOpen] = useState(false);
  const [actionForm, setActionForm] = useState({ asset: null, action_type: 'Maintenance Start', site: '', remarks: '', photo: '' });

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyData, setHistoryData] = useState({ asset: null, history: [] });
  const [historyLoading, setHistoryLoading] = useState(false);

  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await callMethod('workforce_management.api.assets.get_assets', {
        status: statusFilter === 'all' ? null : statusFilter,
        category: categoryFilter || null,
        site: siteFilter || null,
      });
      setSummary(data?.summary || {});
      setAssets(data?.assets || []);
      setSites(data?.sites || []);
      setEmployees(data?.employees || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter, siteFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openNewAsset = () => {
    setAssetForm(EMPTY_ASSET_FORM);
    setAssetDrawerOpen(true);
  };

  const openEditAsset = (row) => {
    setAssetForm({
      ...EMPTY_ASSET_FORM,
      ...row,
      purchase_cost: row.purchase_cost ? String(row.purchase_cost) : '',
      current_site: row.current_site || '',
    });
    setAssetDrawerOpen(true);
  };

  const openIssue = (row) => {
    setIssueForm({
      asset: row,
      employee: employees[0]?.name || '',
      site: row.current_site || sites[0]?.name || '',
      condition: row.condition || 'Good',
      remarks: '',
    });
    setIssueOpen(true);
  };

  const openReturn = (row) => {
    setReturnForm({
      asset: row,
      condition: 'Good',
      site: '__WAREHOUSE__',
      remarks: '',
      photo: '',
    });
    setReturnOpen(true);
  };

  const openAction = (row) => {
    const defaultAction =
      row.current_status === 'Under Maintenance' ? 'Maintenance Complete' : 'Maintenance Start';
    setActionForm({
      asset: row,
      action_type: defaultAction,
      site: row.current_site || '__WAREHOUSE__',
      remarks: '',
      photo: '',
    });
    setActionOpen(true);
  };

  const openHistory = async (row) => {
    setHistoryOpen(true);
    setHistoryLoading(true);
    try {
      const res = await callMethod('workforce_management.api.assets.get_asset_history', { asset: row.name });
      setHistoryData({ asset: res?.asset || row, history: res?.history || [] });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleSaveAsset = async (e) => {
    e.preventDefault();
    if (!assetForm.asset_code.trim() || !assetForm.asset_name.trim()) {
      toast.error('Asset Code and Asset Name are required.');
      return;
    }
    setSaving(true);
    try {
      await callMethod('workforce_management.api.assets.save_asset', {
        data: {
          ...assetForm,
          purchase_cost: Number(assetForm.purchase_cost || 0),
        },
      });
      toast.success(assetForm.name ? 'Asset updated' : 'Asset registered');
      setAssetDrawerOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleIssueSubmit = async (e) => {
    e.preventDefault();
    if (!issueForm.employee) {
      toast.error('Please select an employee.');
      return;
    }
    setSaving(true);
    try {
      await callMethod('workforce_management.api.assets.issue_asset', {
        payload: {
          asset: issueForm.asset.name,
          employee: issueForm.employee,
          site: issueForm.site || null,
          condition: issueForm.condition,
          remarks: issueForm.remarks,
        },
      });
      toast.success('Asset issued to employee');
      setIssueOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleReturnSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await callMethod('workforce_management.api.assets.return_asset', {
        payload: {
          asset: returnForm.asset.name,
          condition: returnForm.condition,
          site: returnForm.site,
          remarks: returnForm.remarks,
          photo: returnForm.photo || null,
        },
      });
      toast.success('Asset returned');
      setReturnOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleActionSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await callMethod('workforce_management.api.assets.log_asset_issue', {
        payload: {
          asset: actionForm.asset.name,
          action_type: actionForm.action_type,
          site: actionForm.action_type === 'Transferred' ? actionForm.site : null,
          remarks: actionForm.remarks,
          photo: actionForm.photo || null,
        },
      });
      toast.success('Asset lifecycle updated');
      setActionOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    {
      key: 'asset_code',
      header: 'Asset Tag',
      render: (r) => <span className="font-mono-num text-xs font-semibold text-indigo-600">{r.asset_code}</span>,
    },
    {
      key: 'asset_name',
      header: 'Asset / Tool',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">{r.asset_name}</p>
          <p className="text-[11px] text-slate-500">
            {r.category}{r.serial_number ? ` · SN: ${r.serial_number}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'location',
      header: 'Location / Custody',
      render: (r) => (
        <div className="text-xs space-y-1">
          <p className="font-medium text-slate-800 whitespace-nowrap">
            {r.current_site_name || 'Central Warehouse'}
          </p>
          {r.current_status === 'Assigned' && r.assigned_employee_name ? (
            <div className="flex items-center gap-1.5">
              <EmployeeAvatar name={r.assigned_employee_name} role="Field Employee" size="xs" />
              <span className="text-indigo-600 font-medium whitespace-nowrap">
                {r.assigned_employee_name}
              </span>
            </div>
          ) : r.current_status === 'Available' ? (
            <p className="text-slate-400 text-[11px]">In Store</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'condition',
      header: 'Condition',
      render: (r) => <Badge tone={r.condition === 'Damaged' || r.condition === 'Unusable' ? 'rose' : 'slate'}>{r.condition}</Badge>,
    },
    {
      key: 'current_status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.current_status} />,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1 whitespace-nowrap">
          {r.current_status === 'Available' && (
            <Button variant="ghost" size="sm" className="whitespace-nowrap" onClick={() => openIssue(r)}>
              <UserCheck className="h-3.5 w-3.5 text-indigo-600" /> Issue
            </Button>
          )}
          {(r.current_status === 'Assigned' || r.current_status === 'Under Maintenance') && (
            <Button variant="ghost" size="sm" className="whitespace-nowrap" onClick={() => openReturn(r)}>
              <RotateCcw className="h-3.5 w-3.5 text-emerald-600" /> Return
            </Button>
          )}
          <Button variant="ghost" size="icon" onClick={() => openAction(r)} title="Maintenance / Damage / Transfer">
            <Wrench className="h-3.5 w-3.5 text-amber-600" />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => openHistory(r)} title="Custody History">
            <History className="h-3.5 w-3.5 text-slate-600" />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => openEditAsset(r)} title="Edit Asset">
            <Pencil className="h-3.5 w-3.5 text-slate-500" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Physical Assets & Tools</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track tools, machinery, custody handoffs, warehouse/site allocation, and maintenance history.
          </p>
        </div>
        <Button onClick={openNewAsset}>
          <Plus className="h-4 w-4" /> Register Asset
        </Button>
      </div>

      {/* KPI Cards */}
      {loading && assets.length === 0 ? (
        <KpiCardSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Total Assets" value={summary.total || 0} icon={Hammer} tone="indigo" />
          <StatCard label="Available" value={summary.available || 0} icon={CheckCircle2} tone="emerald" />
          <StatCard
            label="Assigned Out"
            value={summary.assigned || 0}
            icon={UserCheck}
            tone="indigo"
            progressPct={summary.total ? ((summary.assigned || 0) / summary.total) * 100 : 0}
            progressLabel="Utilization"
          />
          <StatCard
            label="Maintenance / Damaged"
            value={summary.maintenance_or_damaged || 0}
            icon={Wrench}
            tone={summary.maintenance_or_damaged > 0 ? 'rose' : 'slate'}
          />
        </div>
      )}

      {/* Filters */}
      <Card className="p-4 flex flex-wrap items-center gap-3">
        <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="w-48">
          <option value="">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </Select>
        <Select value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)} className="w-52">
          <option value="">All Locations</option>
          <option value="__WAREHOUSE__">Central Warehouse</option>
          {sites.map((s) => (
            <option key={s.name} value={s.name}>{s.site_name}</option>
          ))}
        </Select>
      </Card>

      {/* Asset Directory */}
      <DataTable
        columns={columns}
        data={assets}
        loading={loading}
        searchPlaceholder="Search asset tag, name, serial, or employee..."
        searchKeys={['asset_code', 'asset_name', 'serial_number', 'assigned_employee_name', 'current_site_name']}
        activeFilter={statusFilter}
        onFilterChange={setStatusFilter}
        filters={[
          { label: 'All', value: 'all' },
          { label: 'Available', value: 'Available' },
          { label: 'Assigned', value: 'Assigned' },
          { label: 'Under Maintenance', value: 'Under Maintenance' },
          { label: 'Damaged', value: 'Damaged' },
        ]}
        emptyIcon={Hammer}
        emptyTitle="No assets registered yet"
        emptyDescription="Register power tools, testing equipment, or machinery to track custody."
        emptyActionLabel="Register Asset"
        onEmptyAction={openNewAsset}
      />

      {/* Register / Edit Asset Drawer */}
      <SlideOverDrawer
        open={assetDrawerOpen}
        onClose={() => setAssetDrawerOpen(false)}
        title={assetForm.name ? `Edit Asset · ${assetForm.asset_code}` : 'Register New Asset'}
        subtitle="Master details, purchase info, and initial location."
        footer={
          <>
            <Button variant="secondary" onClick={() => setAssetDrawerOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveAsset} loading={saving}>Save Asset</Button>
          </>
        }
      >
        <form onSubmit={handleSaveAsset} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Asset Code" required>
              <Input
                mono
                value={assetForm.asset_code}
                disabled={Boolean(assetForm.name)}
                onChange={(e) => setAssetForm((f) => ({ ...f, asset_code: e.target.value }))}
                placeholder="AST-001"
              />
            </FormField>
            <FormField label="Asset Name" required>
              <Input
                value={assetForm.asset_name}
                onChange={(e) => setAssetForm((f) => ({ ...f, asset_name: e.target.value }))}
                placeholder="Bosch Hammer Drill"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Category" required>
              <Select
                value={assetForm.category}
                onChange={(e) => setAssetForm((f) => ({ ...f, category: e.target.value }))}
              >
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </FormField>
            <FormField label="Condition" required>
              <Select
                value={assetForm.condition}
                onChange={(e) => setAssetForm((f) => ({ ...f, condition: e.target.value }))}
              >
                {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField label="Serial Number">
              <Input
                mono
                value={assetForm.serial_number}
                onChange={(e) => setAssetForm((f) => ({ ...f, serial_number: e.target.value }))}
              />
            </FormField>
            <FormField label="Manufacturer">
              <Input
                value={assetForm.manufacturer}
                onChange={(e) => setAssetForm((f) => ({ ...f, manufacturer: e.target.value }))}
              />
            </FormField>
            <FormField label="Model">
              <Input
                value={assetForm.model_name}
                onChange={(e) => setAssetForm((f) => ({ ...f, model_name: e.target.value }))}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField label="Purchase Date">
              <Input
                type="date"
                value={assetForm.purchase_date || ''}
                onChange={(e) => setAssetForm((f) => ({ ...f, purchase_date: e.target.value }))}
              />
            </FormField>
            <FormField label="Purchase Cost (INR)">
              <Input
                mono
                type="number"
                step="0.01"
                value={assetForm.purchase_cost}
                onChange={(e) => setAssetForm((f) => ({ ...f, purchase_cost: e.target.value }))}
              />
            </FormField>
            <FormField label="Warranty Expiry">
              <Input
                type="date"
                value={assetForm.warranty_expiry || ''}
                onChange={(e) => setAssetForm((f) => ({ ...f, warranty_expiry: e.target.value }))}
              />
            </FormField>
          </div>

          <FormField label="Allocated Location">
            <Select
              value={assetForm.current_site}
              onChange={(e) => setAssetForm((f) => ({ ...f, current_site: e.target.value }))}
            >
              <option value="">Central Warehouse</option>
              {sites.map((s) => (
                <option key={s.name} value={s.name}>{s.site_name}</option>
              ))}
            </Select>
          </FormField>

          <FormField label="Asset Photo">
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  const dataUrl = await readFileAsDataUrl(file);
                  setAssetForm((f) => ({ ...f, asset_photo: dataUrl }));
                }
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-200 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-700"
            />
          </FormField>

          <FormField label="Notes">
            <Textarea
              value={assetForm.notes || ''}
              onChange={(e) => setAssetForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </FormField>
        </form>
      </SlideOverDrawer>

      {/* Issue Asset Drawer */}
      <SlideOverDrawer
        open={issueOpen}
        onClose={() => setIssueOpen(false)}
        title={`Issue Asset · ${issueForm.asset?.asset_code || ''}`}
        subtitle={issueForm.asset?.asset_name}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setIssueOpen(false)}>Cancel</Button>
            <Button onClick={handleIssueSubmit} loading={saving}>Confirm Issue</Button>
          </>
        }
      >
        <form onSubmit={handleIssueSubmit} className="space-y-4">
          <FormField label="Assign to Employee" required>
            <Select
              value={issueForm.employee}
              onChange={(e) => setIssueForm((f) => ({ ...f, employee: e.target.value }))}
            >
              <option value="">Select employee...</option>
              {employees.map((emp) => (
                <option key={emp.name} value={emp.name}>
                  {emp.full_name} ({emp.employee_code})
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Deployment Site">
            <Select
              value={issueForm.site}
              onChange={(e) => setIssueForm((f) => ({ ...f, site: e.target.value }))}
            >
              <option value="">Central Warehouse</option>
              {sites.map((s) => (
                <option key={s.name} value={s.name}>{s.site_name}</option>
              ))}
            </Select>
          </FormField>
          <FormField label="Condition on Issue">
            <Select
              value={issueForm.condition}
              onChange={(e) => setIssueForm((f) => ({ ...f, condition: e.target.value }))}
            >
              {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </FormField>
          <FormField label="Remarks">
            <Textarea
              value={issueForm.remarks}
              onChange={(e) => setIssueForm((f) => ({ ...f, remarks: e.target.value }))}
              placeholder="Handoff notes..."
            />
          </FormField>
        </form>
      </SlideOverDrawer>

      {/* Return Asset Drawer */}
      <SlideOverDrawer
        open={returnOpen}
        onClose={() => setReturnOpen(false)}
        title={`Return Asset · ${returnForm.asset?.asset_code || ''}`}
        subtitle={`Currently with ${returnForm.asset?.assigned_employee_name || 'Employee'}`}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setReturnOpen(false)}>Cancel</Button>
            <Button onClick={handleReturnSubmit} loading={saving}>Confirm Return</Button>
          </>
        }
      >
        <form onSubmit={handleReturnSubmit} className="space-y-4">
          <FormField label="Condition on Return" required>
            <Select
              value={returnForm.condition}
              onChange={(e) => setReturnForm((f) => ({ ...f, condition: e.target.value }))}
            >
              {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </FormField>
          <FormField label="Return Location">
            <Select
              value={returnForm.site}
              onChange={(e) => setReturnForm((f) => ({ ...f, site: e.target.value }))}
            >
              <option value="__WAREHOUSE__">Central Warehouse</option>
              {sites.map((s) => (
                <option key={s.name} value={s.name}>{s.site_name}</option>
              ))}
            </Select>
          </FormField>
          <FormField label="Return Photo (Optional)">
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  const dataUrl = await readFileAsDataUrl(file);
                  setReturnForm((f) => ({ ...f, photo: dataUrl }));
                }
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-200 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-700"
            />
          </FormField>
          <FormField label="Remarks">
            <Textarea
              value={returnForm.remarks}
              onChange={(e) => setReturnForm((f) => ({ ...f, remarks: e.target.value }))}
              placeholder="Inspection notes..."
            />
          </FormField>
        </form>
      </SlideOverDrawer>

      {/* Lifecycle Action Drawer */}
      <SlideOverDrawer
        open={actionOpen}
        onClose={() => setActionOpen(false)}
        title={`Asset Action · ${actionForm.asset?.asset_code || ''}`}
        subtitle={actionForm.asset?.asset_name}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setActionOpen(false)}>Cancel</Button>
            <Button onClick={handleActionSubmit} loading={saving}>Submit Action</Button>
          </>
        }
      >
        <form onSubmit={handleActionSubmit} className="space-y-4">
          <FormField label="Action Type" required>
            <Select
              value={actionForm.action_type}
              onChange={(e) => setActionForm((f) => ({ ...f, action_type: e.target.value }))}
            >
              <option value="Maintenance Start">Start Maintenance</option>
              <option value="Maintenance Complete">Complete Maintenance</option>
              <option value="Reported Damaged">Report Damaged</option>
              <option value="Reported Lost">Report Lost</option>
              <option value="Transferred">Reassign Location (Warehouse / Site)</option>
            </Select>
          </FormField>
          {actionForm.action_type === 'Transferred' && (
            <FormField label="Target Location" required>
              <Select
                value={actionForm.site}
                onChange={(e) => setActionForm((f) => ({ ...f, site: e.target.value }))}
              >
                <option value="__WAREHOUSE__">Central Warehouse</option>
                {sites.map((s) => (
                  <option key={s.name} value={s.name}>{s.site_name}</option>
                ))}
              </Select>
            </FormField>
          )}
          <FormField label="Photo (Optional)">
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  const dataUrl = await readFileAsDataUrl(file);
                  setActionForm((f) => ({ ...f, photo: dataUrl }));
                }
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-200 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-700"
            />
          </FormField>
          <FormField label="Remarks" required={actionForm.action_type !== 'Transferred' && actionForm.action_type !== 'Maintenance Complete'}>
            <Textarea
              value={actionForm.remarks}
              onChange={(e) => setActionForm((f) => ({ ...f, remarks: e.target.value }))}
              placeholder="Describe issue, calibration, or transfer notes..."
            />
          </FormField>
        </form>
      </SlideOverDrawer>

      {/* Custody History Timeline Drawer */}
      <SlideOverDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={`Custody Timeline · ${historyData.asset?.asset_code || ''}`}
        subtitle={historyData.asset?.asset_name}
        size="lg"
      >
        {historyData.asset && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500">Current Status & Location</p>
              <p className="text-sm font-semibold text-slate-900 mt-0.5">
                {historyData.asset.current_site_name || 'Central Warehouse'}
                {historyData.asset.purchase_cost ? ` · Cost: ${formatINR(historyData.asset.purchase_cost)}` : ''}
              </p>
            </div>
            <StatusBadge status={historyData.asset.current_status} />
          </div>
        )}

        {historyLoading ? (
          <CardListSkeleton items={3} />
        ) : historyData.history.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No custody movements recorded yet.</p>
        ) : (
          <div className="space-y-3">
            {historyData.history.map((h) => (
              <div key={h.name} className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone="indigo">{h.action_type}</Badge>
                  <span className="font-mono-num text-[11px] text-slate-400">
                    {h.action_date ? String(h.action_date).slice(0, 16) : ''}
                  </span>
                </div>
                <p className="text-xs text-slate-700">
                  {h.employee_name ? <span className="font-semibold">{h.employee_name}</span> : null}
                  {h.site_name ? ` @ ${h.site_name}` : ''}
                  {h.condition_on_action ? ` · Condition: ${h.condition_on_action}` : ''}
                </p>
                {h.remarks && <p className="text-xs text-slate-500">{h.remarks}</p>}
                {h.photo && (
                  <img src={h.photo} alt="Action" className="h-24 rounded-lg border border-slate-200 object-cover mt-1" />
                )}
                <p className="text-[11px] text-slate-400">By {h.performed_by_name || h.performed_by}</p>
              </div>
            ))}
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}
