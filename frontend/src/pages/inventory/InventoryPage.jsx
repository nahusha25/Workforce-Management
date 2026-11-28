import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Boxes,
  History,
  IndianRupee,
  PackagePlus,
  SlidersHorizontal,
  TrendingUp,
  Image as ImageIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { cn, formatINR } from '@/lib/utils';
import {
  Badge,
  Button,
  Card,
  DataTable,
  FormField,
  Input,
  KpiCardSkeleton,
  Select,
  SlideOverDrawer,
  StatCard,
  StatusBadge,
  Textarea,
} from '@/components/ui';

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function InventoryPage() {
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState({
    active_skus: 0,
    low_stock_alerts: 0,
    movements_today: 0,
    estimated_stock_value: 0,
  });
  const [stockRows, setStockRows] = useState([]);
  const [movements, setMovements] = useState([]);
  const [sites, setSites] = useState([]);
  const [materials, setMaterials] = useState([]);

  const [siteFilter, setSiteFilter] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [activeTab, setActiveTab] = useState('stock'); // 'stock' | 'ledger'
  const [movementTypeFilter, setMovementTypeFilter] = useState('all');

  // Drawers
  const [inwardOpen, setInwardOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState(null);
  const [saving, setSaving] = useState(false);

  const [inwardForm, setInwardForm] = useState({
    site: '',
    material: '',
    quantity: '',
    unit_cost: '',
    reorder_level: '',
    challan_or_bill_photo: '',
    remarks: '',
  });

  const [transferForm, setTransferForm] = useState({
    from_site: '',
    to_site: '',
    material: '',
    quantity: '',
    remarks: '',
  });

  const [adjustForm, setAdjustForm] = useState({
    site: '',
    material: '',
    adjustment_mode: 'Set Exact',
    quantity: '',
    reorder_level: '',
    remarks: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await callMethod('workforce_management.api.inventory.get_inventory_dashboard', {
        site: siteFilter || null,
        low_stock_only: lowStockOnly ? 1 : 0,
      });
      setSummary(data?.summary || {});
      setStockRows(data?.stock || []);
      setMovements(data?.movements || []);
      setSites(data?.sites || []);
      setMaterials(data?.materials || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [siteFilter, lowStockOnly]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openInward = (preset = {}) => {
    const matObj = materials.find((m) => m.name === preset.material);
    setInwardForm({
      site: preset.site || siteFilter || sites[0]?.name || '',
      material: preset.material || materials[0]?.name || '',
      quantity: '',
      unit_cost: matObj ? String(matObj.standard_unit_cost || 0) : '',
      reorder_level: preset.reorder_level !== undefined ? String(preset.reorder_level) : '',
      challan_or_bill_photo: '',
      remarks: '',
    });
    setInwardOpen(true);
  };

  const openTransfer = (preset = {}) => {
    const defaultFrom = preset.site || siteFilter || sites[0]?.name || '';
    const defaultTo = sites.find((s) => s.name !== defaultFrom)?.name || '';
    setTransferForm({
      from_site: defaultFrom,
      to_site: defaultTo,
      material: preset.material || materials[0]?.name || '',
      quantity: '',
      remarks: '',
    });
    setTransferOpen(true);
  };

  const openAdjust = (preset = {}) => {
    setAdjustForm({
      site: preset.site || siteFilter || sites[0]?.name || '',
      material: preset.material || materials[0]?.name || '',
      adjustment_mode: 'Set Exact',
      quantity: preset.current_qty !== undefined ? String(preset.current_qty) : '',
      reorder_level: preset.reorder_level !== undefined ? String(preset.reorder_level) : '',
      remarks: '',
    });
    setAdjustOpen(true);
  };

  const sourceAvailableQty = useMemo(() => {
    if (!transferForm.from_site || !transferForm.material) return null;
    const match = stockRows.find(
      (r) => r.site === transferForm.from_site && r.material === transferForm.material
    );
    return match ? Number(match.current_qty || 0) : 0;
  }, [stockRows, transferForm.from_site, transferForm.material]);

  const handleInwardSubmit = async (e) => {
    e.preventDefault();
    if (!inwardForm.site || !inwardForm.material || Number(inwardForm.quantity) <= 0) {
      toast.error('Site, Material, and a positive Quantity are required.');
      return;
    }
    setSaving(true);
    try {
      await callMethod('workforce_management.api.inventory.record_stock_inward', {
        payload: {
          ...inwardForm,
          quantity: Number(inwardForm.quantity),
          unit_cost: inwardForm.unit_cost !== '' ? Number(inwardForm.unit_cost) : null,
          reorder_level: inwardForm.reorder_level !== '' ? Number(inwardForm.reorder_level) : null,
        },
      });
      toast.success('Stock inward recorded');
      setInwardOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleTransferSubmit = async (e) => {
    e.preventDefault();
    if (!transferForm.from_site || !transferForm.to_site || !transferForm.material || Number(transferForm.quantity) <= 0) {
      toast.error('Please complete all transfer fields with a positive quantity.');
      return;
    }
    setSaving(true);
    try {
      await callMethod('workforce_management.api.inventory.transfer_site_stock', {
        payload: {
          ...transferForm,
          quantity: Number(transferForm.quantity),
        },
      });
      toast.success('Inter-site transfer completed');
      setTransferOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    if (!adjustForm.site || !adjustForm.material || adjustForm.quantity === '' || !adjustForm.remarks.trim()) {
      toast.error('Site, Material, Quantity, and Remarks are required.');
      return;
    }
    setSaving(true);
    try {
      await callMethod('workforce_management.api.inventory.adjust_site_stock', {
        payload: {
          ...adjustForm,
          quantity: Number(adjustForm.quantity),
          reorder_level: adjustForm.reorder_level !== '' ? Number(adjustForm.reorder_level) : null,
        },
      });
      toast.success('Stock balance adjusted');
      setAdjustOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const filteredMovements = useMemo(() => {
    if (movementTypeFilter === 'all') return movements;
    return movements.filter((m) => m.movement_type === movementTypeFilter);
  }, [movements, movementTypeFilter]);

  const stockColumns = [
    {
      key: 'site_name',
      header: 'Project Site',
      render: (r) => <span className="font-semibold text-slate-900">{r.site_name || r.site}</span>,
    },
    {
      key: 'material_name',
      header: 'Material',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">{r.material_name}</p>
          <p className="text-[11px] font-mono-num text-slate-400">{r.material}</p>
        </div>
      ),
    },
    {
      key: 'current_qty',
      header: 'Available Qty',
      align: 'right',
      render: (r) => (
        <span className="font-mono-num font-bold text-slate-900">
          {Number(r.current_qty || 0).toFixed(2)} <span className="text-xs font-normal text-slate-500">{r.uom}</span>
        </span>
      ),
    },
    {
      key: 'reorder_level',
      header: 'Reorder Threshold',
      align: 'right',
      render: (r) => (
        <span className="font-mono-num text-xs text-slate-600">
          {Number(r.reorder_level || 0).toFixed(2)} {r.uom}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Stock Status',
      render: (r) => <StatusBadge status={r.is_low_stock ? 'Low Stock' : 'In Stock'} />,
    },
    {
      key: 'valuation_amount',
      header: 'Est. Value',
      align: 'right',
      render: (r) => <span className="font-mono-num tabular-nums font-semibold text-slate-900 whitespace-nowrap">{formatINR(r.valuation_amount)}</span>,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1 whitespace-nowrap">
          <Button variant="ghost" size="sm" className="whitespace-nowrap" onClick={() => openInward(r)} title="Record Inward">
            <PackagePlus className="h-3.5 w-3.5 text-emerald-600" />
            Inward
          </Button>
          <Button variant="ghost" size="sm" className="whitespace-nowrap" onClick={() => openTransfer(r)} title="Transfer Stock">
            <ArrowLeftRight className="h-3.5 w-3.5 text-indigo-600" />
            Transfer
          </Button>
          <Button variant="ghost" size="icon" onClick={() => openAdjust(r)} title="Adjust Balance">
            <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" />
          </Button>
        </div>
      ),
    },
  ];

  const ledgerColumns = [
    {
      key: 'movement_date',
      header: 'Timestamp',
      render: (r) => (
        <span className="font-mono-num text-xs text-slate-600">
          {r.movement_date ? String(r.movement_date).slice(0, 16) : '—'}
        </span>
      ),
    },
    {
      key: 'movement_type',
      header: 'Type',
      render: (r) => <StatusBadge status={r.movement_type} />,
    },
    {
      key: 'material_name',
      header: 'Material',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">{r.material_name}</p>
          <p className="text-[11px] font-mono-num text-slate-400">{r.material}</p>
        </div>
      ),
    },
    {
      key: 'route',
      header: 'Site Route',
      render: (r) => (
        <span className="text-xs text-slate-700">
          {r.from_site_name && r.to_site_name
            ? `${r.from_site_name} → ${r.to_site_name}`
            : r.to_site_name
              ? `→ ${r.to_site_name}`
              : r.from_site_name
                ? `${r.from_site_name} →`
                : '—'}
        </span>
      ),
    },
    {
      key: 'quantity',
      header: 'Qty (Before → After)',
      align: 'right',
      render: (r) => (
        <div className="text-right">
          <p className="font-mono-num font-bold text-slate-900">
            {Number(r.quantity || 0).toFixed(2)} {r.uom}
          </p>
          <p className="text-[11px] font-mono-num text-slate-400">
            {Number(r.before_qty || 0).toFixed(1)} → {Number(r.after_qty || 0).toFixed(1)}
          </p>
        </div>
      ),
    },
    {
      key: 'performed_by_name',
      header: 'Actor / Remarks',
      render: (r) => (
        <div className="max-w-[220px]">
          <p className="text-xs font-medium text-slate-800 truncate">{r.performed_by_name || r.performed_by}</p>
          {r.remarks && <p className="text-[11px] text-slate-500 truncate">{r.remarks}</p>}
        </div>
      ),
    },
    {
      key: 'challan_or_bill_photo',
      header: 'Challan',
      align: 'center',
      render: (r) =>
        r.challan_or_bill_photo ? (
          <button
            type="button"
            onClick={() => setPreviewPhoto(r.challan_or_bill_photo)}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer"
          >
            <ImageIcon className="h-3.5 w-3.5" /> View
          </button>
        ) : (
          <span className="text-xs text-slate-300">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Site Material Inventory</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Live site-wise stock balances, inward receipts, inter-site transfers, and immutable ledger.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => openAdjust()}>
            <SlidersHorizontal className="h-4 w-4" /> Adjust
          </Button>
          <Button variant="secondary" onClick={() => openTransfer()}>
            <ArrowLeftRight className="h-4 w-4" /> Transfer
          </Button>
          <Button onClick={() => openInward()}>
            <PackagePlus className="h-4 w-4" /> Record Inward
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      {loading && stockRows.length === 0 ? (
        <KpiCardSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Active SKUs Tracked"
            value={summary.active_skus || 0}
            icon={Boxes}
            tone="indigo"
            subtext="Site-material combinations"
          />
          <StatCard
            label="Low Stock Alerts"
            value={summary.low_stock_alerts || 0}
            icon={AlertTriangle}
            tone={summary.low_stock_alerts > 0 ? 'rose' : 'emerald'}
            subtext="At or below reorder level"
          />
          <StatCard
            label="Movements Today"
            value={summary.movements_today || 0}
            icon={TrendingUp}
            tone="amber"
            subtext="Inward, transfers & usage"
          />
          <StatCard
            label="Estimated Stock Value"
            value={formatINR(summary.estimated_stock_value || 0)}
            icon={IndianRupee}
            tone="emerald"
            subtext="Based on standard unit cost"
          />
        </div>
      )}

      {/* Filter & Tab Bar */}
      <Card className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('stock')}
            className={cn(
              'px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5',
              activeTab === 'stock'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            )}
          >
            <Boxes className="h-3.5 w-3.5" /> Live Site Stock
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ledger')}
            className={cn(
              'px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5',
              activeTab === 'ledger'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            )}
          >
            <History className="h-3.5 w-3.5" /> Movement Ledger
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="w-52"
          >
            <option value="">All Project Sites</option>
            {sites.map((s) => (
              <option key={s.name} value={s.name}>
                {s.site_name}
              </option>
            ))}
          </Select>

          {activeTab === 'stock' && (
            <button
              type="button"
              onClick={() => setLowStockOnly((v) => !v)}
              className={cn(
                'px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer flex items-center gap-1.5',
                lowStockOnly
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              )}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Low Stock Only
            </button>
          )}
        </div>
      </Card>

      {/* Main Table */}
      {activeTab === 'stock' ? (
        <DataTable
          columns={stockColumns}
          data={stockRows}
          loading={loading}
          searchPlaceholder="Search material or site..."
          searchKeys={['material_name', 'material', 'site_name']}
          emptyIcon={Boxes}
          emptyTitle="No site stock records yet"
          emptyDescription="Record an inward material receipt to initialize live stock tracking at a site."
          emptyActionLabel="Record Stock Inward"
          onEmptyAction={() => openInward()}
        />
      ) : (
        <DataTable
          columns={ledgerColumns}
          data={filteredMovements}
          loading={loading}
          searchPlaceholder="Search material, site, or remarks..."
          searchKeys={['material_name', 'from_site_name', 'to_site_name', 'remarks', 'performed_by_name']}
          activeFilter={movementTypeFilter}
          onFilterChange={setMovementTypeFilter}
          filters={[
            { label: 'All', value: 'all' },
            { label: 'Inward', value: 'Inward' },
            { label: 'Transfers', value: 'Inter-Site Transfer' },
            { label: 'Consumption', value: 'Work Consumption' },
            { label: 'Adjustment', value: 'Adjustment' },
          ]}
          emptyIcon={History}
          emptyTitle="No stock movements recorded"
          emptyDescription="Stock inward, transfers, and approved work consumptions will appear here."
        />
      )}

      {/* Inward Drawer */}
      <SlideOverDrawer
        open={inwardOpen}
        onClose={() => setInwardOpen(false)}
        title="Record Stock Inward"
        subtitle="Add incoming material stock to a project site and log a ledger entry."
        footer={
          <>
            <Button variant="secondary" onClick={() => setInwardOpen(false)}>Cancel</Button>
            <Button onClick={handleInwardSubmit} loading={saving}>Save Inward</Button>
          </>
        }
      >
        <form onSubmit={handleInwardSubmit} className="space-y-4">
          <FormField label="Project Site" required>
            <Select
              value={inwardForm.site}
              onChange={(e) => setInwardForm((f) => ({ ...f, site: e.target.value }))}
            >
              <option value="">Select site...</option>
              {sites.map((s) => (
                <option key={s.name} value={s.name}>{s.site_name}</option>
              ))}
            </Select>
          </FormField>

          <FormField label="Material" required>
            <Select
              value={inwardForm.material}
              onChange={(e) => {
                const mat = materials.find((m) => m.name === e.target.value);
                setInwardForm((f) => ({
                  ...f,
                  material: e.target.value,
                  unit_cost: mat ? String(mat.standard_unit_cost || 0) : f.unit_cost,
                }));
              }}
            >
              <option value="">Select material...</option>
              {materials.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.material_name} ({m.uom})
                </option>
              ))}
            </Select>
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField label="Quantity" required>
              <Input
                mono
                type="number"
                step="0.001"
                min="0.001"
                value={inwardForm.quantity}
                onChange={(e) => setInwardForm((f) => ({ ...f, quantity: e.target.value }))}
                placeholder="0.00"
              />
            </FormField>
            <FormField label="Unit Cost (INR)">
              <Input
                mono
                type="number"
                step="0.01"
                value={inwardForm.unit_cost}
                onChange={(e) => setInwardForm((f) => ({ ...f, unit_cost: e.target.value }))}
                placeholder="0.00"
              />
            </FormField>
            <FormField label="Reorder Level">
              <Input
                mono
                type="number"
                step="0.001"
                value={inwardForm.reorder_level}
                onChange={(e) => setInwardForm((f) => ({ ...f, reorder_level: e.target.value }))}
                placeholder="Optional"
              />
            </FormField>
          </div>

          <FormField label="Challan / Delivery Bill Photo">
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  const dataUrl = await readFileAsDataUrl(file);
                  setInwardForm((f) => ({ ...f, challan_or_bill_photo: dataUrl }));
                }
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-200 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100"
            />
            {inwardForm.challan_or_bill_photo && (
              <img
                src={inwardForm.challan_or_bill_photo}
                alt="Challan preview"
                className="mt-2 h-24 rounded-lg border border-slate-200 object-cover"
              />
            )}
          </FormField>

          <FormField label="Remarks">
            <Textarea
              value={inwardForm.remarks}
              onChange={(e) => setInwardForm((f) => ({ ...f, remarks: e.target.value }))}
              placeholder="Supplier name, challan number, or delivery notes..."
            />
          </FormField>
        </form>
      </SlideOverDrawer>

      {/* Transfer Drawer */}
      <SlideOverDrawer
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="Inter-Site Stock Transfer"
        subtitle="Atomically move material stock from one site to another."
        footer={
          <>
            <Button variant="secondary" onClick={() => setTransferOpen(false)}>Cancel</Button>
            <Button onClick={handleTransferSubmit} loading={saving}>Confirm Transfer</Button>
          </>
        }
      >
        <form onSubmit={handleTransferSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="From Site" required>
              <Select
                value={transferForm.from_site}
                onChange={(e) => setTransferForm((f) => ({ ...f, from_site: e.target.value }))}
              >
                <option value="">Select source...</option>
                {sites.map((s) => (
                  <option key={s.name} value={s.name}>{s.site_name}</option>
                ))}
              </Select>
            </FormField>
            <FormField label="To Site" required>
              <Select
                value={transferForm.to_site}
                onChange={(e) => setTransferForm((f) => ({ ...f, to_site: e.target.value }))}
              >
                <option value="">Select destination...</option>
                {sites.map((s) => (
                  <option key={s.name} value={s.name}>{s.site_name}</option>
                ))}
              </Select>
            </FormField>
          </div>

          <FormField label="Material" required>
            <Select
              value={transferForm.material}
              onChange={(e) => setTransferForm((f) => ({ ...f, material: e.target.value }))}
            >
              <option value="">Select material...</option>
              {materials.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.material_name} ({m.uom})
                </option>
              ))}
            </Select>
          </FormField>

          {sourceAvailableQty !== null && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">Available at Source Site</span>
              <Badge tone={sourceAvailableQty > 0 ? 'emerald' : 'rose'}>
                <span className="font-mono-num">{sourceAvailableQty.toFixed(2)}</span>
              </Badge>
            </div>
          )}

          <FormField label="Transfer Quantity" required>
            <Input
              mono
              type="number"
              step="0.001"
              min="0.001"
              value={transferForm.quantity}
              onChange={(e) => setTransferForm((f) => ({ ...f, quantity: e.target.value }))}
              placeholder="0.00"
            />
          </FormField>

          <FormField label="Remarks">
            <Textarea
              value={transferForm.remarks}
              onChange={(e) => setTransferForm((f) => ({ ...f, remarks: e.target.value }))}
              placeholder="Reason for transfer or vehicle/dispatch ref..."
            />
          </FormField>
        </form>
      </SlideOverDrawer>

      {/* Adjust Drawer */}
      <SlideOverDrawer
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        title="Manual Stock Adjustment"
        subtitle="Correct stock balance or reorder threshold with mandatory audit remarks."
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdjustOpen(false)}>Cancel</Button>
            <Button onClick={handleAdjustSubmit} loading={saving}>Apply Adjustment</Button>
          </>
        }
      >
        <form onSubmit={handleAdjustSubmit} className="space-y-4">
          <FormField label="Project Site" required>
            <Select
              value={adjustForm.site}
              onChange={(e) => setAdjustForm((f) => ({ ...f, site: e.target.value }))}
            >
              <option value="">Select site...</option>
              {sites.map((s) => (
                <option key={s.name} value={s.name}>{s.site_name}</option>
              ))}
            </Select>
          </FormField>

          <FormField label="Material" required>
            <Select
              value={adjustForm.material}
              onChange={(e) => setAdjustForm((f) => ({ ...f, material: e.target.value }))}
            >
              <option value="">Select material...</option>
              {materials.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.material_name} ({m.uom})
                </option>
              ))}
            </Select>
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField label="Adjustment Mode" required>
              <Select
                value={adjustForm.adjustment_mode}
                onChange={(e) => setAdjustForm((f) => ({ ...f, adjustment_mode: e.target.value }))}
              >
                <option value="Set Exact">Set Exact Qty</option>
                <option value="Add">Add (+)</option>
                <option value="Deduct">Deduct (-)</option>
              </Select>
            </FormField>
            <FormField label="Quantity" required>
              <Input
                mono
                type="number"
                step="0.001"
                min="0"
                value={adjustForm.quantity}
                onChange={(e) => setAdjustForm((f) => ({ ...f, quantity: e.target.value }))}
              />
            </FormField>
            <FormField label="Reorder Level">
              <Input
                mono
                type="number"
                step="0.001"
                min="0"
                value={adjustForm.reorder_level}
                onChange={(e) => setAdjustForm((f) => ({ ...f, reorder_level: e.target.value }))}
                placeholder="Optional"
              />
            </FormField>
          </div>

          <FormField label="Audit Remarks" required>
            <Textarea
              value={adjustForm.remarks}
              onChange={(e) => setAdjustForm((f) => ({ ...f, remarks: e.target.value }))}
              placeholder="Physical count reconciliation, wastage, or damage reason..."
            />
          </FormField>
        </form>
      </SlideOverDrawer>

      {/* Photo Preview Drawer */}
      <SlideOverDrawer
        open={Boolean(previewPhoto)}
        onClose={() => setPreviewPhoto(null)}
        title="Challan / Bill Photo"
        size="md"
      >
        {previewPhoto && (
          <img
            src={previewPhoto}
            alt="Challan or bill"
            className="w-full rounded-xl border border-slate-200 object-contain max-h-[70vh]"
          />
        )}
      </SlideOverDrawer>
    </div>
  );
}
