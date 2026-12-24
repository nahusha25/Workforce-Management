import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Trash2,
  Camera,
  AlertTriangle,
  CheckCircle2,
  Send,
  Save,
  Package,
  Wrench,
  MapPin,
  Receipt,
  X,
  Image as ImageIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { localDate } from '@/lib/utils';
import { readImage } from '@/lib/image';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  FormField,
  Input,
  Lightbox,
  Select,
  Skeleton,
  StatusBadge,
  Textarea,
} from '@/components/ui';

// Items a supervisor has decided on can no longer be edited
const REVIEWED = ['Approved', 'Rejected'];

function newEmptyMeasurement() {
  return {
    _key: `m-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    start_point: '',
    end_point: '',
    quantity: '',
    remarks: '',
  };
}

function newEmptyActivityLine(defaultWo = '', defaultActivity = '', defaultUom = '') {
  return {
    _key: `a-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    work_order: defaultWo,
    activity: defaultActivity,
    unit_of_measure: defaultUom,
    start_photo: '',
    progress_photo: '',
    end_photo: '',
    review_status: 'Pending',
    review_remarks: '',
    measurements: [newEmptyMeasurement()],
  };
}

function newEmptyMaterial(defaultMat = '', defaultCost = 0) {
  return {
    _key: `mat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    material: defaultMat,
    usage_type: 'Site Stock',
    stock_ownership: 'Company Owned',
    quantity: '',
    unit_cost: defaultCost || '',
    bill_photo: '',
    review_status: 'Pending',
    review_remarks: '',
  };
}

function PhotoUploadTile({ label, value, disabled, onChange, onPreview }) {
  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImage(file);
      onChange(dataUrl);
    } catch (err) {
      toast.error(err.message || 'Could not load image');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="border border-slate-200 rounded-xl p-2.5 bg-slate-50/70 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-slate-500">{label}</span>
        {value && !disabled && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-slate-400 hover:text-rose-600 p-0.5 rounded"
            title="Remove photo"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {value ? (
        <button
          type="button"
          onClick={() => onPreview(value)}
          className="relative group h-24 w-full rounded-lg overflow-hidden border border-slate-200 bg-white cursor-pointer"
        >
          <img src={value} alt={label} className="h-full w-full object-cover" />
          <span className="absolute inset-0 bg-ink/0 group-hover:bg-ink/25 transition-colors flex items-center justify-center">
            <ImageIcon className="h-5 w-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
          </span>
        </button>
      ) : (
        <label
          className={`h-24 rounded-lg border-2 border-dashed border-slate-300 bg-white flex flex-col items-center justify-center gap-1 text-slate-400 ${
            disabled ? 'opacity-60 cursor-not-allowed' : 'hover:border-indigo-400 hover:text-indigo-600 cursor-pointer'
          } transition-colors`}
        >
          <Camera className="h-5 w-5" />
          <span className="text-[11px] font-medium">{disabled ? 'No Photo' : 'Capture / Upload'}</span>
          {!disabled && <input type="file" accept="image/*" className="hidden" onChange={handleFile} />}
        </label>
      )}
    </div>
  );
}

export function FieldWorkLogPage() {
  const [workDate, setWorkDate] = useState(() => localDate());
  const [selectedSite, setSelectedSite] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [ctx, setCtx] = useState(null);
  const [logName, setLogName] = useState(null);
  const [logStatus, setLogStatus] = useState('Draft');
  const [remarks, setRemarks] = useState('');
  const [activityLines, setActivityLines] = useState([]);
  const [materialEntries, setMaterialEntries] = useState([]);
  const [previewImage, setPreviewImage] = useState('');

  const hydrateFromContext = useCallback((res) => {
    setCtx(res);
    const log = res?.daily_log;
    if (log) {
      setLogName(log.name);
      setLogStatus(log.status || 'Draft');
      setSelectedSite(log.site || res.effective_site || '');
      setRemarks(log.remarks || '');
      setActivityLines(
        (log.activity_lines || []).map((line) => ({
          ...line,
          _key: line.name,
          measurements:
            line.measurements && line.measurements.length > 0
              ? line.measurements.map((m, idx) => ({ ...m, _key: m.name || `${line.name}-${idx}` }))
              : [newEmptyMeasurement()],
        }))
      );
      setMaterialEntries(
        (log.material_entries || []).map((mat) => ({
          ...mat,
          _key: mat.name,
        }))
      );
    } else {
      setLogName(null);
      setLogStatus('Draft');
      setSelectedSite(res?.effective_site || res?.assigned_sites?.[0]?.name || '');
      setRemarks('');
      setActivityLines([newEmptyActivityLine()]);
      setMaterialEntries([]);
    }
  }, []);

  const loadContext = useCallback(
    async (targetDate, targetSite) => {
      setLoading(true);
      try {
        const res = await callMethod('workforce_management.api.work_log.get_work_log_form_context', {
          work_date: targetDate,
          site: targetSite || undefined,
        });
        hydrateFromContext(res);
      } catch (err) {
        toast.error(err.message || 'Failed to load daily work log');
      } finally {
        setLoading(false);
      }
    },
    [hydrateFromContext]
  );

  useEffect(() => {
    loadContext(localDate(), '');
  }, [loadContext]);

  // What the form held when it was last loaded or saved, to notice unsaved work
  const formState = () => JSON.stringify([remarks, activityLines, materialEntries]);
  const savedStateRef = useRef('');
  useEffect(() => {
    savedStateRef.current = formState();
    // eslint-disable-next-line
  }, [ctx]);

  const openLog = (nextDate, nextSite) => {
    if (!nextDate) return;
    if (
      savedStateRef.current !== formState() &&
      !window.confirm('This log has changes you have not saved. Leave without saving?')
    ) {
      return;
    }
    setWorkDate(nextDate);
    setSelectedSite(nextSite);
    loadContext(nextDate, nextSite);
  };

  const isEditable = !logName || logStatus === 'Draft' || logStatus === 'Correction Required';

  const siteWorkOrders = useMemo(() => {
    const all = ctx?.work_orders || [];
    if (!selectedSite) return all;
    return all.filter((w) => w.site === selectedSite);
  }, [ctx?.work_orders, selectedSite]);

  const activityMap = useMemo(() => {
    const m = {};
    for (const a of ctx?.activities || []) m[a.name] = a;
    return m;
  }, [ctx?.activities]);

  const materialMap = useMemo(() => {
    const m = {};
    for (const mat of ctx?.materials || []) m[mat.name] = mat;
    return m;
  }, [ctx?.materials]);

  const supervisorFeedbackItems = useMemo(() => {
    const notes = [];
    activityLines.forEach((l, idx) => {
      if (l.review_remarks && (l.review_status === 'Correction Required' || l.review_status === 'Rejected')) {
        notes.push(`Activity #${idx + 1} (${l.activity_name || l.activity}): ${l.review_remarks}`);
      }
    });
    materialEntries.forEach((m, idx) => {
      if (m.review_remarks && (m.review_status === 'Correction Required' || m.review_status === 'Rejected')) {
        notes.push(`Material #${idx + 1} (${m.material_name || m.material}): ${m.review_remarks}`);
      }
    });
    return notes;
  }, [activityLines, materialEntries]);

  const totalMaterialCost = useMemo(() => {
    return materialEntries.reduce((sum, m) => {
      const qty = Number(m.quantity || 0);
      const unit = Number(m.unit_cost || 0);
      return sum + qty * unit;
    }, 0);
  }, [materialEntries]);

  const updateLine = (key, patch) => {
    setActivityLines((prev) => prev.map((l) => (l._key === key ? { ...l, ...patch } : l)));
  };

  const addMeasurement = (lineKey) => {
    setActivityLines((prev) =>
      prev.map((l) =>
        l._key === lineKey ? { ...l, measurements: [...(l.measurements || []), newEmptyMeasurement()] } : l
      )
    );
  };

  const updateMeasurement = (lineKey, mKey, patch) => {
    setActivityLines((prev) =>
      prev.map((l) =>
        l._key === lineKey
          ? {
              ...l,
              measurements: (l.measurements || []).map((m) => (m._key === mKey ? { ...m, ...patch } : m)),
            }
          : l
      )
    );
  };

  const removeMeasurement = (lineKey, mKey) => {
    setActivityLines((prev) =>
      prev.map((l) => {
        if (l._key !== lineKey) return l;
        const next = (l.measurements || []).filter((m) => m._key !== mKey);
        return { ...l, measurements: next.length ? next : [newEmptyMeasurement()] };
      })
    );
  };

  const updateMaterial = (key, patch) => {
    setMaterialEntries((prev) => prev.map((m) => (m._key === key ? { ...m, ...patch } : m)));
  };

  const handleSave = async (submit) => {
    if (!selectedSite) {
      toast.error('Please select a project site.');
      return;
    }

    const preparedLines = activityLines
      .filter((l) => l.work_order || l.activity)
      .map((l) => ({
        name: l.name,
        work_order: l.work_order,
        activity: l.activity,
        unit_of_measure: l.unit_of_measure,
        start_photo: l.start_photo,
        progress_photo: l.progress_photo,
        end_photo: l.end_photo,
        measurements: (l.measurements || [])
          .filter((m) => m.start_point || m.end_point || m.quantity)
          .map((m) => ({
            start_point: m.start_point,
            end_point: m.end_point,
            quantity: Number(m.quantity || 0),
            remarks: m.remarks || '',
          })),
      }));

    const preparedMaterials = materialEntries
      .filter((m) => m.material)
      .map((m) => ({
        name: m.name,
        material: m.material,
        usage_type: m.usage_type,
        stock_ownership: m.stock_ownership || 'Company Owned',
        quantity: Number(m.quantity || 0),
        unit_cost:
          m.usage_type === 'Site Stock' && m.stock_ownership === 'Client Supplied'
            ? 0
            : Number(m.unit_cost || 0),
        bill_photo: m.bill_photo,
      }));

    if (submit && preparedLines.length === 0) {
      toast.error('Please complete at least one activity line before submitting.');
      return;
    }

    setSaving(true);
    try {
      const saved = await callMethod('workforce_management.api.work_log.save_daily_work_log', {
        payload: {
          name: logName,
          work_date: workDate,
          site: selectedSite,
          attendance: ctx?.today_attendance?.name || undefined,
          remarks,
          submit,
          activity_lines: preparedLines,
          material_entries: preparedMaterials,
        },
      });
      toast.success(submit ? 'Daily work log submitted for verification.' : 'Draft saved.');
      setCtx((prev) => (prev ? { ...prev, daily_log: saved } : prev));
      hydrateFromContext({ ...(ctx || {}), daily_log: saved });
    } catch (err) {
      toast.error(err.message || 'Failed to save daily work log');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-24">
      {/* Header & Site Selector */}
      <Card>
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="page-title">Daily Work Log</h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Measurements, photos and materials for one site and day
              </p>
            </div>
            <div className="flex items-center gap-2">
              {logName && <span className="text-xs font-mono-num text-slate-400">{logName}</span>}
              <StatusBadge status={logStatus} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <FormField label="Work Date">
              <Input
                type="date"
                value={workDate}
                max={localDate()}
                onChange={(e) => openLog(e.target.value, selectedSite)}
              />
            </FormField>
            <FormField label="Project Site">
              <Select
                value={selectedSite}
                onChange={(e) => openLog(workDate, e.target.value)}
              >
                {!selectedSite && <option value="">Select a site</option>}
                {(ctx?.assigned_sites || []).map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.site_name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          {ctx?.today_attendance ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span>
                Checked in at <strong className="font-semibold">{ctx.today_attendance.site_name}</strong> (
                <span className="font-mono-num">
                  {String(ctx.today_attendance.check_in_time || '').slice(11, 16)}
                </span>
                )
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>No attendance check-in found for {workDate}. You can still log work against your assigned site.</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Supervisor Correction / Rejection Banner */}
      {(logStatus === 'Correction Required' || logStatus === 'Rejected') && (
        <div
          className={`rounded-xl border p-4 flex items-start gap-3 ${
            logStatus === 'Correction Required'
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
          <div className="space-y-1 text-sm">
            <p className="font-semibold">
              {logStatus === 'Correction Required'
                ? 'Supervisor Requested Corrections — Please update and resubmit'
                : 'Daily Work Log Rejected by Supervisor'}
            </p>
            {supervisorFeedbackItems.length > 0 ? (
              <ul className="list-disc pl-4 space-y-0.5 text-xs">
                {supervisorFeedbackItems.map((note, i) => (
                  <li key={i}>{note}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs opacity-90">Review the highlighted items below for supervisor remarks.</p>
            )}
          </div>
        </div>
      )}

      {/* Activity Lines Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">
              Work Activities ({activityLines.length})
            </h2>
          </div>
          {isEditable && (
            <Button
              size="sm"
              variant="secondary"
              icon={Plus}
              onClick={() => setActivityLines((prev) => [...prev, newEmptyActivityLine()])}
            >
              Add Activity
            </Button>
          )}
        </div>

        {activityLines.length === 0 ? (
          <Card>
            <CardContent className="p-6">
              <EmptyState
                icon={Wrench}
                title="No activities added yet"
                description="Add a work activity line with point-to-point measurements and progress photos."
                action={
                  isEditable && (
                    <Button
                      size="sm"
                      icon={Plus}
                      onClick={() => setActivityLines([newEmptyActivityLine()])}
                    >
                      Add First Activity
                    </Button>
                  )
                }
              />
            </CardContent>
          </Card>
        ) : (
          activityLines.map((line, lineIdx) => {
            const locked = !isEditable || REVIEWED.includes(line.review_status);
            const lineTotal = (line.measurements || []).reduce(
              (acc, m) => acc + Number(m.quantity || 0),
              0
            );
            return (
              <Card key={line._key} className="overflow-hidden">
                <CardHeader className="bg-slate-50/70 border-b border-slate-200 py-3 px-4 flex flex-row items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="h-6 w-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {lineIdx + 1}
                    </span>
                    <CardTitle className="text-sm truncate">
                      {activityMap[line.activity]?.activity_name || line.activity_name || 'Activity Line'}
                    </CardTitle>
                    {line.review_status && line.review_status !== 'Pending' && (
                      <StatusBadge status={line.review_status} />
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge tone="indigo">
                      <span className="font-mono-num">
                        {lineTotal.toFixed(2)} {line.unit_of_measure || 'Units'}
                      </span>
                    </Badge>
                    {!locked && activityLines.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setActivityLines((prev) => prev.filter((item) => item._key !== line._key))
                        }
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                        title="Remove activity"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="p-4 space-y-4">
                  {line.review_remarks && (
                    <div className="text-xs rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2">
                      <strong>Supervisor Remark:</strong> {line.review_remarks}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <FormField label="Work Order" required>
                      <Select
                        value={line.work_order}
                        disabled={locked}
                        onChange={(e) => {
                          const wo = siteWorkOrders.find((w) => w.name === e.target.value);
                          const act = wo?.activity ? activityMap[wo.activity] : null;
                          updateLine(line._key, {
                            work_order: e.target.value,
                            activity: line.activity || wo?.activity || '',
                            unit_of_measure: line.unit_of_measure || act?.uom || wo?.uom || '',
                          });
                        }}
                      >
                        <option value="">
                          {siteWorkOrders.length ? 'Select Work Order' : 'No open work orders at this site'}
                        </option>
                        {siteWorkOrders.map((w) => (
                          <option key={w.name} value={w.name}>
                            {w.work_order_title} ({w.name})
                          </option>
                        ))}
                      </Select>
                    </FormField>

                    <FormField label="Activity" required>
                      <Select
                        value={line.activity}
                        disabled={locked}
                        onChange={(e) => {
                          const act = activityMap[e.target.value];
                          updateLine(line._key, {
                            activity: e.target.value,
                            unit_of_measure: act?.uom || '',
                          });
                        }}
                      >
                        <option value="">Select Activity</option>
                        {(ctx?.activities || []).map((a) => (
                          <option key={a.name} value={a.name}>
                            {a.activity_name} ({a.uom})
                          </option>
                        ))}
                      </Select>
                    </FormField>
                  </div>

                  {/* Point-to-Point Measurements */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">
                        Point-to-Point Measurements
                      </span>
                      {!locked && (
                        <button
                          type="button"
                          onClick={() => addMeasurement(line._key)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Row
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      {(line.measurements || []).map((m) => (
                        <div
                          key={m._key}
                          className="grid grid-cols-12 gap-2 items-center bg-slate-50 border border-slate-200 rounded-lg p-2"
                        >
                          <div className="col-span-6 sm:col-span-4">
                            <Input
                              placeholder="From (Pole 1)"
                              value={m.start_point}
                              disabled={locked}
                              onChange={(e) =>
                                updateMeasurement(line._key, m._key, { start_point: e.target.value })
                              }
                            />
                          </div>
                          <div className="col-span-6 sm:col-span-4">
                            <Input
                              placeholder="To (Pole 2)"
                              value={m.end_point}
                              disabled={locked}
                              onChange={(e) =>
                                updateMeasurement(line._key, m._key, { end_point: e.target.value })
                              }
                            />
                          </div>
                          <div className="col-span-10 sm:col-span-3">
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              className="font-mono-num"
                              placeholder={`Qty (${line.unit_of_measure || 'Units'})`}
                              value={m.quantity}
                              disabled={locked}
                              onChange={(e) =>
                                updateMeasurement(line._key, m._key, { quantity: e.target.value })
                              }
                            />
                          </div>
                          <div className="col-span-2 sm:col-span-1 flex justify-end">
                            {!locked && (
                              <button
                                type="button"
                                onClick={() => removeMeasurement(line._key, m._key)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 rounded"
                                title="Remove row"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Start / Progress / End Photos */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <PhotoUploadTile
                      label="Start Photo"
                      value={line.start_photo}
                      disabled={locked}
                      onChange={(val) => updateLine(line._key, { start_photo: val })}
                      onPreview={setPreviewImage}
                    />
                    <PhotoUploadTile
                      label="Progress Photo"
                      value={line.progress_photo}
                      disabled={locked}
                      onChange={(val) => updateLine(line._key, { progress_photo: val })}
                      onPreview={setPreviewImage}
                    />
                    <PhotoUploadTile
                      label="End Photo"
                      value={line.end_photo}
                      disabled={locked}
                      onChange={(val) => updateLine(line._key, { end_photo: val })}
                      onPreview={setPreviewImage}
                    />
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      {/* Materials & Local Purchases Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">
              Materials & Local Purchases ({materialEntries.length})
            </h2>
          </div>
          {isEditable && (
            <Button
              size="sm"
              variant="secondary"
              icon={Plus}
              onClick={() => setMaterialEntries((prev) => [...prev, newEmptyMaterial()])}
            >
              Add Material
            </Button>
          )}
        </div>

        {materialEntries.length === 0 ? (
          <Card>
            <CardContent className="p-5 text-center text-xs text-slate-500">
              No materials logged yet. Click <strong>Add Material</strong> if you consumed site stock or made a local purchase.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {materialEntries.map((mat, idx) => {
              const locked = !isEditable || REVIEWED.includes(mat.review_status);
              const matMeta = materialMap[mat.material];
              const rowTotal = Number(mat.quantity || 0) * Number(mat.unit_cost || 0);
              const isHighValue = rowTotal >= 5000;

              return (
                <Card key={mat._key}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-500">#{idx + 1}</span>
                        {isHighValue && (
                          <Badge tone="rose" dot>
                            High Value (&ge; &#8377;5,000)
                          </Badge>
                        )}
                        {mat.review_status && mat.review_status !== 'Pending' && (
                          <StatusBadge status={mat.review_status} />
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-bold font-mono-num text-slate-900">
                          &#8377;{rowTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                        {!locked && (
                          <button
                            type="button"
                            onClick={() =>
                              setMaterialEntries((prev) => prev.filter((m) => m._key !== mat._key))
                            }
                            className="p-1 text-slate-400 hover:text-rose-600 rounded"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {mat.review_remarks && (
                      <div className="text-xs rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2">
                        <strong>Supervisor Remark:</strong> {mat.review_remarks}
                      </div>
                    )}

                    {/* Usage Type & Stock Source Toggle */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                          {['Site Stock', 'Local Purchase'].map((type) => (
                            <button
                              key={type}
                              type="button"
                              disabled={locked}
                              onClick={() => {
                                const isClient = (mat.stock_ownership || 'Company Owned') === 'Client Supplied';
                                const nextCost =
                                  type === 'Site Stock'
                                    ? isClient
                                      ? 0
                                      : matMeta?.standard_unit_cost ?? mat.unit_cost
                                    : mat.unit_cost;
                                updateMaterial(mat._key, { usage_type: type, unit_cost: nextCost });
                              }}
                              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                mat.usage_type === type
                                  ? 'bg-indigo-600 text-white shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {type === 'Site Stock' ? 'Consumed from Site Stock' : 'Local Purchase'}
                            </button>
                          ))}
                        </div>

                        {mat.usage_type === 'Site Stock' && (
                          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                            {[
                              { label: 'Company Stock', value: 'Company Owned' },
                              { label: 'Client-Supplied', value: 'Client Supplied' },
                            ].map((src) => {
                              const active = (mat.stock_ownership || 'Company Owned') === src.value;
                              return (
                                <button
                                  key={src.value}
                                  type="button"
                                  disabled={locked}
                                  onClick={() => {
                                    const nextCost =
                                      src.value === 'Client Supplied'
                                        ? 0
                                        : matMeta?.standard_unit_cost ?? mat.unit_cost;
                                    updateMaterial(mat._key, {
                                      stock_ownership: src.value,
                                      unit_cost: nextCost,
                                    });
                                  }}
                                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                    active
                                      ? src.value === 'Client Supplied'
                                        ? 'bg-amber-600 text-white shadow-xs'
                                        : 'bg-ink text-white shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  {src.label}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {mat.usage_type === 'Site Stock' && matMeta && (
                        <Badge
                          tone={
                            (mat.stock_ownership || 'Company Owned') === 'Client Supplied'
                              ? 'amber'
                              : matMeta.tracking_enabled
                                ? 'indigo'
                                : 'slate'
                          }
                        >
                          {matMeta.tracking_enabled
                            ? `Available (${
                                (mat.stock_ownership || 'Company Owned') === 'Client Supplied'
                                  ? 'Client'
                                  : 'Company'
                              }): ${
                                (mat.stock_ownership || 'Company Owned') === 'Client Supplied'
                                  ? (matMeta.client_available_qty ?? 0)
                                  : (matMeta.company_available_qty ?? matMeta.available_qty ?? 0)
                              } ${matMeta.uom}`
                            : 'Live stock tracking ready'}
                        </Badge>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div className="sm:col-span-2">
                        <FormField label="Material" required>
                          <Select
                            value={mat.material}
                            disabled={locked}
                            onChange={(e) => {
                              const selected = materialMap[e.target.value];
                              updateMaterial(mat._key, {
                                material: e.target.value,
                                unit_cost:
                                  mat.usage_type === 'Site Stock' && mat.stock_ownership === 'Client Supplied'
                                    ? 0
                                    : (selected?.standard_unit_cost ?? mat.unit_cost),
                              });
                            }}
                          >
                            <option value="">Select Material</option>
                            {(ctx?.materials || []).map((m) => (
                              <option key={m.name} value={m.name}>
                                {m.material_name} ({m.uom})
                              </option>
                            ))}
                          </Select>
                        </FormField>
                      </div>
                      <FormField label={`Quantity (${matMeta?.uom || 'Units'})`} required>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          className="font-mono-num"
                          value={mat.quantity}
                          disabled={locked}
                          onChange={(e) => updateMaterial(mat._key, { quantity: e.target.value })}
                        />
                      </FormField>
                      <FormField label="Unit Cost (&#8377;)">
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          className="font-mono-num"
                          value={mat.unit_cost}
                          disabled={locked}
                          onChange={(e) => updateMaterial(mat._key, { unit_cost: e.target.value })}
                        />
                      </FormField>
                    </div>

                    {mat.usage_type === 'Local Purchase' && (
                      <div className="pt-1">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
                          <Receipt className="h-3.5 w-3.5 text-indigo-600" />
                          <span>Purchase Bill Photo (Required for Local Purchase)</span>
                        </div>
                        <div className="max-w-xs">
                          <PhotoUploadTile
                            label="Bill / Receipt"
                            value={mat.bill_photo}
                            disabled={locked}
                            onChange={(val) => updateMaterial(mat._key, { bill_photo: val })}
                            onPreview={setPreviewImage}
                          />
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* General Remarks */}
      <Card>
        <CardContent className="p-4">
          <FormField label="Daily Notes / Remarks">
            <Textarea
              rows={2}
              placeholder="Optional summary notes for your supervisor..."
              value={remarks}
              disabled={!isEditable}
              onChange={(e) => setRemarks(e.target.value)}
            />
          </FormField>
        </CardContent>
      </Card>

      {/* Sticky Bottom Action Bar */}
      <div className="fixed bottom-[5.5rem] lg:bottom-0 inset-x-3 lg:inset-x-0 lg:left-[var(--sidebar-w)] z-20 bg-surface/95 backdrop-blur-md border lg:border-0 lg:border-t border-slate-200 rounded-2xl lg:rounded-none shadow-lift lg:shadow-none px-4 py-3">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            <span>Material </span>
            <strong className="font-mono-num text-slate-900">
              &#8377;{totalMaterialCost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </strong>
          </div>
          {isEditable ? (
            <div className="flex items-center gap-2 ml-auto">
              <Button
                variant="secondary"
                icon={Save}
                loading={saving}
                onClick={() => handleSave(false)}
              >
                Save draft
              </Button>
              <Button
                variant="primary"
                icon={Send}
                loading={saving}
                onClick={() => handleSave(true)}
              >
                Submit
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-sm font-medium text-slate-600">
              <CheckCircle2 className="h-4 w-4" />
              <span>{logStatus}. No more changes can be made.</span>
            </div>
          )}
        </div>
      </div>

      <Lightbox src={previewImage} onClose={() => setPreviewImage('')} />
    </div>
  );
}
