import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Hammer, MapPin, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FormField,
  Select,
  SlideOverDrawer,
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

export function FieldAssetsPage() {
  const [loading, setLoading] = useState(true);
  const [assets, setAssets] = useState([]);
  const [reportOpen, setReportOpen] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [actionType, setActionType] = useState('Reported Damaged');
  const [remarks, setRemarks] = useState('');
  const [photo, setPhoto] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await callMethod('workforce_management.api.assets.get_my_assigned_assets');
      setAssets(data?.assets || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openReport = (asset) => {
    setSelectedAsset(asset);
    setActionType('Reported Damaged');
    setRemarks('');
    setPhoto('');
    setReportOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!remarks.trim()) {
      toast.error('Please describe the damage or maintenance issue.');
      return;
    }
    setSaving(true);
    try {
      await callMethod('workforce_management.api.assets.log_asset_issue', {
        payload: {
          asset: selectedAsset.name,
          action_type: actionType,
          remarks,
          photo: photo || null,
        },
      });
      toast.success('Issue reported to supervisor');
      setReportOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">My Assigned Tools & Assets</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Tools and equipment currently in your custody. Report damage or maintenance needs immediately.
        </p>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <Card key={i} className="p-4 h-28 animate-pulse bg-slate-100" />
          ))}
        </div>
      ) : assets.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={Hammer}
            title="No tools currently assigned"
            description="Tools or testing equipment issued to you by your supervisor will appear here."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {assets.map((asset) => (
            <Card key={asset.name} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                {asset.asset_photo ? (
                  <img
                    src={asset.asset_photo}
                    alt={asset.asset_name}
                    className="h-14 w-14 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="h-14 w-14 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
                    <Hammer className="h-6 w-6" />
                  </div>
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num text-xs font-semibold text-indigo-600">{asset.asset_code}</span>
                    <StatusBadge status={asset.current_status} />
                    <Badge tone="slate">{asset.condition}</Badge>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 mt-1">{asset.asset_name}</h3>
                  <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                    <span>{asset.category}</span>
                    {asset.serial_number && <span className="font-mono-num">· SN: {asset.serial_number}</span>}
                    {asset.current_site_name && (
                      <span className="inline-flex items-center gap-1 text-slate-600">
                        · <MapPin className="h-3 w-3" /> {asset.current_site_name}
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => openReport(asset)}
                className="shrink-0"
              >
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                Report Damage / Maintenance
              </Button>
            </Card>
          ))}
        </div>
      )}

      <SlideOverDrawer
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title={`Report Issue · ${selectedAsset?.asset_code || ''}`}
        subtitle={selectedAsset?.asset_name}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setReportOpen(false)}>Cancel</Button>
            <Button onClick={handleSubmit} loading={saving}>Submit Report</Button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField label="Issue Type" required>
            <Select value={actionType} onChange={(e) => setActionType(e.target.value)}>
              <option value="Reported Damaged">Report Damaged</option>
              <option value="Maintenance Start">Needs Maintenance / Repair</option>
              <option value="Reported Lost">Report Lost</option>
            </Select>
          </FormField>

          <FormField label="Photo Evidence (Optional)">
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  const dataUrl = await readFileAsDataUrl(file);
                  setPhoto(dataUrl);
                }
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-200 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-700"
            />
            {photo && (
              <img src={photo} alt="Preview" className="mt-2 h-28 rounded-lg border border-slate-200 object-cover" />
            )}
          </FormField>

          <FormField label="Description / Remarks" required>
            <Textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Describe what happened or what repair is needed..."
            />
          </FormField>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
