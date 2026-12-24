import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Clock,
  MapPin,
  Wrench,
  Package,
  History,
  Image as ImageIcon,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  FormField,
  Lightbox,
  Modal,
  Skeleton,
  StatusBadge,
  Textarea,
} from '@/components/ui';

export function EmployeeDayReviewPage() {
  const { employee, date } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const logParam = searchParams.get('log');
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  const [verifyingDay, setVerifyingDay] = useState(false);
  const [previewImage, setPreviewImage] = useState('');
  const [reviewModal, setReviewModal] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadDetail = useCallback(async () => {
    try {
      const res = await callMethod('workforce_management.api.verification.get_employee_day_detail', {
        employee,
        date,
        daily_work_log: logParam || undefined,
      });
      setDetail(res);
    } catch (err) {
      toast.error(err.message || 'Failed to load employee day detail');
    } finally {
      setLoading(false);
    }
  }, [employee, date, logParam]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleReviewItem = async (itemType, itemName, action, remarkText = '') => {
    if ((action === 'Rejected' || action === 'Correction Required') && !remarkText.trim()) {
      toast.error(`Remarks are mandatory for '${action}'.`);
      return;
    }
    setSubmittingReview(true);
    try {
      await callMethod('workforce_management.api.verification.review_work_item', {
        item_type: itemType,
        item_name: itemName,
        action,
        remarks: remarkText.trim(),
      });
      toast.success(`Item marked as ${action}.`);
      setReviewModal(null);
      setRemarks('');
      await loadDetail();
    } catch (err) {
      toast.error(err.message || 'Failed to submit review');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleCompleteDayVerification = async () => {
    if (!detail?.daily_log?.name) return;
    setVerifyingDay(true);
    try {
      await callMethod('workforce_management.api.verification.complete_day_verification', {
        daily_work_log: detail.daily_log.name,
      });
      toast.success('Day verification completed and logged to audit history.');
      await loadDetail();
    } catch (err) {
      toast.error(err.message || 'Could not complete day verification');
    } finally {
      setVerifyingDay(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto space-y-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  const emp = detail?.employee;
  const att = detail?.attendance;
  const log = detail?.daily_log;

  const allItems = [...(log?.activity_lines || []), ...(log?.material_entries || [])];
  const pendingCount = allItems.filter((i) => i.review_status === 'Pending').length;
  const correctionCount = allItems.filter((i) => i.review_status === 'Correction Required').length;
  const isDraft = log?.status === 'Draft';
  const canReview = Boolean(log && !log.day_verified && !isDraft);
  const canCompleteDay = canReview && allItems.length > 0 && pendingCount === 0 && correctionCount === 0;
  let nextStep = '';
  if (isDraft) nextStep = 'Still a draft. You can review it once it is submitted.';
  else if (canReview && pendingCount > 0) nextStep = `${pendingCount} left to review`;
  else if (canReview && correctionCount > 0) nextStep = `Waiting for ${correctionCount} correction${correctionCount === 1 ? '' : 's'}`;

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <Button
          variant="ghost"
          size="sm"
          icon={ArrowLeft}
          onClick={() => navigate('/supervisor/verification')}
        >
          Back to queue
        </Button>
        <span className="text-sm font-semibold text-slate-600">
          {new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'long' })}
        </span>
      </div>

      {/* Top Summary Strip */}
      <Card>
        <CardContent className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="page-title">{emp?.full_name}</h1>
              <Badge tone="slate">
                <span className="font-mono-num">{emp?.employee_code}</span>
              </Badge>
              {log && <StatusBadge status={log.status} />}
              {log?.day_verified ? (
                <Badge tone="emerald" dot>
                  Day Verified
                </Badge>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
              {att ? (
                <>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-indigo-600" />
                    <strong>{att.site_name}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono-num">
                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                    In: {String(att.check_in_time || '').slice(11, 16) || '—'} | Out:{' '}
                    {att.check_out_time ? String(att.check_out_time).slice(11, 16) : 'Active'} (
                    {att.total_working_hours || 0}h)
                  </span>
                  <Badge tone={att.is_geofence_flagged ? 'rose' : 'emerald'} dot>
                    {att.is_geofence_flagged
                      ? `Out of Geofence (${Math.round(att.check_in_distance_m || 0)}m)`
                      : `Within Geofence (${Math.round(att.check_in_distance_m || 0)}m)`}
                  </Badge>
                </>
              ) : (
                <span className="text-amber-700">No attendance check-in recorded for {date}.</span>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2.5 shrink-0">
            {canReview && (
              <Button
                variant="primary"
                icon={ShieldCheck}
                disabled={!canCompleteDay}
                loading={verifyingDay}
                onClick={handleCompleteDayVerification}
              >
                Verify day
              </Button>
            )}
            {nextStep && <span className="text-sm text-amber-700 font-medium">{nextStep}</span>}
          </div>
        </CardContent>
      </Card>

      {!log ? (
        <Card>
          <CardContent className="p-8">
            <EmptyState
              icon={Wrench}
              title="No Daily Work Log Submitted"
              description={`${emp?.full_name || 'This employee'} has not logged any work activities or materials for ${date}.`}
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Activity Lines */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">
                Work Activity Lines ({log.activity_lines?.length || 0})
              </h2>
            </div>

            {(log.activity_lines || []).map((line) => (
              <Card key={line.name}>
                <CardHeader className="bg-slate-50/70 border-b border-slate-200 py-3 px-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-sm">{line.activity_name || line.activity}</CardTitle>
                      <StatusBadge status={line.review_status} />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Work Order: <span className="font-medium text-slate-700">{line.work_order_title || line.work_order}</span>
                      {' • '}
                      Total Qty:{' '}
                      <span className="font-mono-num font-semibold text-indigo-700">
                        {Number(line.total_quantity || 0).toFixed(2)} {line.unit_of_measure}
                      </span>
                    </p>
                  </div>

                  {canReview && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={CheckCircle2}
                        onClick={() => handleReviewItem('activity', line.name, 'Approved')}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={RotateCcw}
                        onClick={() => {
                          setRemarks(line.review_remarks || '');
                          setReviewModal({
                            itemType: 'activity',
                            itemName: line.name,
                            title: line.activity_name || line.activity,
                            action: 'Correction Required',
                          });
                        }}
                      >
                        Correction
                      </Button>
                      <Button
                        size="sm"
                        variant="quietDanger"
                        icon={XCircle}
                        onClick={() => {
                          setRemarks(line.review_remarks || '');
                          setReviewModal({
                            itemType: 'activity',
                            itemName: line.name,
                            title: line.activity_name || line.activity,
                            action: 'Rejected',
                          });
                        }}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </CardHeader>

                <CardContent className="p-4 space-y-4">
                  {line.review_remarks && (
                    <div className="text-xs rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2">
                      <strong>Review Remark:</strong> {line.review_remarks}
                    </div>
                  )}

                  {/* Measurements Table */}
                  {line.measurements && line.measurements.length > 0 && (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2">#</th>
                            <th className="px-3 py-2">Start Point</th>
                            <th className="px-3 py-2">End Point</th>
                            <th className="px-3 py-2 text-right">Quantity ({line.unit_of_measure})</th>
                            <th className="px-3 py-2">Remarks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {line.measurements.map((m, idx) => (
                            <tr key={m.name || idx}>
                              <td className="px-3 py-2 font-mono-num text-slate-400">{idx + 1}</td>
                              <td className="px-3 py-2 font-medium text-slate-800">{m.start_point}</td>
                              <td className="px-3 py-2 font-medium text-slate-800">{m.end_point}</td>
                              <td className="px-3 py-2 text-right font-mono-num font-semibold text-slate-900">
                                {Number(m.quantity || 0).toFixed(2)}
                              </td>
                              <td className="px-3 py-2 text-slate-500">{m.remarks || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Photos */}
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { label: 'Start Photo', src: line.start_photo },
                      { label: 'Progress Photo', src: line.progress_photo },
                      { label: 'End Photo', src: line.end_photo },
                    ].map((photo) => (
                      <div key={photo.label} className="space-y-1">
                        <p className="text-[11px] font-semibold text-slate-400">
                          {photo.label}
                        </p>
                        {photo.src ? (
                          <button
                            type="button"
                            onClick={() => setPreviewImage(photo.src)}
                            className="relative group h-24 w-full rounded-lg overflow-hidden border border-slate-200 bg-slate-100 cursor-pointer"
                          >
                            <img src={photo.src} alt={photo.label} className="h-full w-full object-cover" />
                            <span className="absolute inset-0 bg-ink/0 group-hover:bg-ink/30 transition-colors flex items-center justify-center">
                              <ImageIcon className="h-5 w-5 text-white opacity-0 group-hover:opacity-100" />
                            </span>
                          </button>
                        ) : (
                          <div className="h-24 rounded-lg border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center text-[11px] text-slate-400">
                            Not uploaded
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Material Entries */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Material Entries ({log.material_entries?.length || 0})
                </h2>
              </div>
              <span className="text-xs font-mono-num font-bold text-slate-800">
                Total Spend: &#8377;{Number(log.total_material_cost || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>

            {(!log.material_entries || log.material_entries.length === 0) ? (
              <Card>
                <CardContent className="p-5 text-xs text-slate-500 text-center">
                  No material entries logged for this day.
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-2.5">
                {log.material_entries.map((mat) => (
                  <Card key={mat.name}>
                    <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-slate-900">
                            {mat.material_name || mat.material}
                          </span>
                          <Badge tone={mat.usage_type === 'Local Purchase' ? 'indigo' : 'slate'}>
                            {mat.usage_type}
                          </Badge>
                          {mat.is_high_value ? (
                            <Badge tone="rose" dot>
                              High Value (&ge; &#8377;5,000)
                            </Badge>
                          ) : null}
                          <StatusBadge status={mat.review_status} />
                        </div>
                        <p className="text-xs font-mono-num text-slate-600">
                          Qty: {mat.quantity} {mat.uom} &times; &#8377;{Number(mat.unit_cost || 0).toFixed(2)} ={' '}
                          <strong className="text-slate-900">
                            &#8377;{Number(mat.total_cost || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </strong>
                        </p>
                        {mat.review_remarks && (
                          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1">
                            <strong>Remark:</strong> {mat.review_remarks}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {mat.bill_photo && (
                          <button
                            type="button"
                            onClick={() => setPreviewImage(mat.bill_photo)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                          >
                            <ImageIcon className="h-3.5 w-3.5" />
                            View Bill
                          </button>
                        )}
                        {canReview && (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={CheckCircle2}
                              onClick={() => handleReviewItem('material', mat.name, 'Approved')}
                            >
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={RotateCcw}
                              onClick={() => {
                                setRemarks(mat.review_remarks || '');
                                setReviewModal({
                                  itemType: 'material',
                                  itemName: mat.name,
                                  title: mat.material_name || mat.material,
                                  action: 'Correction Required',
                                });
                              }}
                            >
                              Correction
                            </Button>
                            <Button
                              size="sm"
                              variant="quietDanger"
                              icon={XCircle}
                              onClick={() => {
                                setRemarks(mat.review_remarks || '');
                                setReviewModal({
                                  itemType: 'material',
                                  itemName: mat.name,
                                  title: mat.material_name || mat.material,
                                  action: 'Rejected',
                                });
                              }}
                            >
                              Reject
                            </Button>
                          </>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>

          {/* Verification Audit History */}
          <Card>
            <CardHeader className="border-b border-slate-100 py-3 px-4 justify-start gap-2">
              <History className="h-4 w-4 text-indigo-600" />
              <CardTitle className="text-sm">Verification Audit History</CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              {(!log.audit_history || log.audit_history.length === 0) ? (
                <p className="text-xs text-slate-500">No verification actions recorded yet.</p>
              ) : (
                <div className="space-y-3">
                  {log.audit_history.map((entry, idx) => (
                    <div key={entry.name || idx} className="flex items-start gap-3 text-xs border-l-2 border-indigo-200 pl-3 py-0.5">
                      <div className="flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">{entry.actor_name || entry.actor}</span>
                          <StatusBadge status={entry.action} />
                          <span className="text-slate-500">{entry.target_item}</span>
                        </div>
                        {entry.remarks && <p className="text-slate-600">{entry.remarks}</p>}
                      </div>
                      <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                        {String(entry.timestamp || '').slice(0, 16)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <Modal
        open={Boolean(reviewModal)}
        onClose={() => setReviewModal(null)}
        title={reviewModal?.action === 'Rejected' ? 'Reject item' : 'Ask for a correction'}
      >
        {reviewModal && (
          <div className="space-y-5">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                {reviewModal.action === 'Rejected' ? 'Reject this item?' : 'Ask for a correction'}
              </h3>
              <p className="text-sm text-slate-500 mt-1">{reviewModal.title}</p>
            </div>
            <FormField label="What is wrong?" required hint="The employee sees this message">
              <Textarea
                rows={3}
                placeholder="End photo is missing for poles 4 to 5."
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
              />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setReviewModal(null)}>
                Cancel
              </Button>
              <Button
                variant={reviewModal.action === 'Rejected' ? 'danger' : 'primary'}
                loading={submittingReview}
                onClick={() =>
                  handleReviewItem(reviewModal.itemType, reviewModal.itemName, reviewModal.action, remarks)
                }
              >
                {reviewModal.action === 'Rejected' ? 'Reject' : 'Send back'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Lightbox src={previewImage} onClose={() => setPreviewImage('')} />
    </div>
  );
}
