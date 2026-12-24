import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MapPin, Plus, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { parseGoogleMapsCoordinates } from '@/utils/geolocation';
import { formatCoords } from '@/lib/utils';
import { SitesMap } from '@/components/map/SitesMap';
import { SiteLocationPicker } from '@/components/map/SiteLocationPicker';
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
  site_name: '',
  project: '',
  assigned_supervisor: '',
  status: 'Active',
  latitude: 12.971599,
  longitude: 77.594566,
  geofence_radius_m: 150,
  address: '',
};

export function SitesPage() {
  const [rows, setRows] = useState([]);
  const [projects, setProjects] = useState([]);
  const [supervisors, setSupervisors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [pasteCoords, setPasteCoords] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sitesData, projData, supData] = await Promise.all([
        callMethod('workforce_management.api.master_data.list_sites'),
        callMethod('workforce_management.api.master_data.list_projects'),
        callMethod('workforce_management.api.master_data.list_supervisor_users'),
      ]);
      setRows(sitesData || []);
      setProjects(projData || []);
      setSupervisors(supData || []);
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
    setForm({ ...EMPTY_FORM, project: projects[0]?.name || '' });
    setDrawerOpen(true);
  };

  const openEdit = (row) => {
    setForm({ ...EMPTY_FORM, ...row });
    setDrawerOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.site_name.trim() || !form.project) {
      toast.error('Site Name and Project are required.');
      return;
    }
    setSaving(true);
    try {
      await callMethod('workforce_management.api.master_data.save_site', {
        data: {
          ...form,
          latitude: Number(form.latitude),
          longitude: Number(form.longitude),
          geofence_radius_m: Number(form.geofence_radius_m),
        },
      });
      toast.success(form.name ? 'Project Site updated' : 'Project Site created');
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
    if (!window.confirm(`Delete site "${row.site_name}"?`)) return;
    try {
      await callMethod('workforce_management.api.master_data.delete_site', { name: row.name });
      toast.success('Site deleted');
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columns = [
    {
      key: 'site_name',
      header: 'Site',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">{r.site_name}</p>
          <p className="text-xs text-slate-400">{r.project}</p>
        </div>
      ),
    },
    {
      key: 'coords',
      header: 'GPS Coordinates',
      render: (r) => (
        <span className="font-mono-num text-xs text-slate-600">{formatCoords(r.latitude, r.longitude)}</span>
      ),
    },
    {
      key: 'geofence_radius_m',
      header: 'Check-in radius',
      render: (r) => (
        <span className="font-mono-num font-semibold text-slate-900">{r.geofence_radius_m} m</span>
      ),
    },
    {
      key: 'assigned_supervisor',
      header: 'Supervisor',
      render: (r) => <span className="text-xs text-slate-700">{r.assigned_supervisor || 'Unassigned'}</span>,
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
          <h1 className="page-title">Project Sites</h1>
          <p className="text-sm text-slate-500">
            Where the crew works, and how close they must be to check in.
          </p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" />
          Add Project Site
        </Button>
      </div>

      <SitesMap sites={filtered} onSelect={openEdit} />

      <DataTable
        columns={columns}
        data={filtered}
        loading={loading}
        searchPlaceholder="Search sites, projects, or supervisors..."
        searchKeys={['site_name', 'project', 'assigned_supervisor']}
        filters={[
          { label: 'All', value: 'all' },
          { label: 'Active', value: 'Active' },
          { label: 'Inactive', value: 'Inactive' },
        ]}
        activeFilter={statusFilter}
        onFilterChange={setStatusFilter}
        emptyIcon={MapPin}
        emptyTitle="No project sites configured"
        emptyDescription="Add a physical work site and set its geofence radius on the interactive map."
        emptyActionLabel="Add Project Site"
        onEmptyAction={openNew}
        onRowClick={openEdit}
      />

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={form.name ? `Edit ${form.site_name}` : 'New Project Site'}
        subtitle="Set GPS pin and permitted attendance geofence radius"
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawerOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave} loading={saving}>
              {form.name ? 'Save Changes' : 'Create Site'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Site Name" required>
              <Input
                value={form.site_name}
                onChange={(e) => setForm({ ...form, site_name: e.target.value })}
                placeholder="Substation Sector 14"
                disabled={Boolean(form.name)}
              />
            </FormField>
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Assigned Supervisor">
              <Select
                value={form.assigned_supervisor || ''}
                onChange={(e) => setForm({ ...form, assigned_supervisor: e.target.value })}
              >
                <option value="">Unassigned</option>
                {supervisors.map((u) => (
                  <option key={u.name} value={u.name}>
                    {u.full_name || u.name} ({u.name})
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Status" required>
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </Select>
            </FormField>
          </div>

          {/* Interactive Leaflet Map Picker */}
          <SiteLocationPicker
            latitude={form.latitude}
            longitude={form.longitude}
            radiusMeters={form.geofence_radius_m}
            onChange={(lat, lng) => setForm((prev) => ({ ...prev, latitude: lat, longitude: lng }))}
          />

          <FormField
            label="Paste Google Maps Coordinates"
            hint="Paste '12.971598, 77.594566' or a Google Maps URL containing @lat,lng to snap the pin"
          >
            <Input
              mono
              value={pasteCoords}
              onChange={(e) => {
                const val = e.target.value;
                setPasteCoords(val);
                const parsed = parseGoogleMapsCoordinates(val);
                if (parsed) {
                  setForm((prev) => ({ ...prev, latitude: parsed.lat, longitude: parsed.lng }));
                  toast.success(`Pinned ${parsed.lat}, ${parsed.lng}`);
                }
              }}
              placeholder="12.971598, 77.594566 or https://maps.google.com/.../@12.971598,77.594566,17z"
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Latitude" required>
              <Input
                type="number"
                step="0.000001"
                mono
                value={form.latitude}
                onChange={(e) => setForm({ ...form, latitude: e.target.value })}
              />
            </FormField>
            <FormField label="Longitude" required>
              <Input
                type="number"
                step="0.000001"
                mono
                value={form.longitude}
                onChange={(e) => setForm({ ...form, longitude: e.target.value })}
              />
            </FormField>
            <FormField label="Geofence Radius (m)" required>
              <Input
                type="number"
                min="10"
                step="10"
                mono
                value={form.geofence_radius_m}
                onChange={(e) => setForm({ ...form, geofence_radius_m: e.target.value })}
              />
            </FormField>
          </div>

          <FormField label="Site Address">
            <Textarea
              rows={2}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Landmark, road, city..."
            />
          </FormField>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
