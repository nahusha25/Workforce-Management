import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MapPin,
  Navigation,
  Camera,
  Clock,
  LogIn,
  LogOut,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Select, Skeleton } from '@/components/ui';
import { GpsAccuracyBadge } from '@/components/GpsAccuracyBadge';
import { sampleBestGpsPosition } from '@/utils/geolocation';

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dphi = toRad(lat2 - lat1);
  const dlambda = toRad(lng2 - lng1);
  const a = Math.sin(dphi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dlambda / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDuration(startTimeStr) {
  if (!startTimeStr) return '00:00:00';
  const start = new Date(startTimeStr.replace(' ', 'T'));
  if (Number.isNaN(start.getTime())) return '00:00:00';
  const diffSec = Math.max(0, Math.floor((Date.now() - start.getTime()) / 1000));
  const h = String(Math.floor(diffSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
  const s = String(diffSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function FieldAttendancePage() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [selectedSite, setSelectedSite] = useState('');
  const [coords, setCoords] = useState(null);
  const [gpsError, setGpsError] = useState('');
  const [locating, setLocating] = useState(false);
  const [selfie, setSelfie] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [elapsed, setElapsed] = useState('00:00:00');
  const [checkoutModal, setCheckoutModal] = useState(null);
  const gpsSessionRef = useRef(null);

  const loadAttendance = useCallback(async () => {
    try {
      const res = await callMethod('workforce_management.api.attendance.get_my_attendance');
      setData(res);
      if (res?.today_record && !res.today_record.check_out_time) {
        setSelectedSite(res.today_record.site);
      } else if (res?.assigned_sites?.length && !selectedSite) {
        setSelectedSite(res.assigned_sites[0].name);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load attendance');
    } finally {
      setLoading(false);
    }
  }, [selectedSite]);

  const captureGps = useCallback(async () => {
    gpsSessionRef.current?.cancel();
    setLocating(true);
    setGpsError('');

    const session = sampleBestGpsPosition({
      targetAccuracy: 15,
      maxDurationMs: 8000,
      onUpdate: (fix) => {
        setCoords({ lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy });
      },
    });
    gpsSessionRef.current = session;

    try {
      const best = await session.promise;
      if (!best) return;
      setCoords({ lat: best.lat, lng: best.lng, accuracy: best.accuracy });
    } catch (err) {
      setGpsError(err.message || 'Unable to retrieve GPS location.');
    } finally {
      setLocating(false);
    }
  }, []);

  useEffect(() => {
    loadAttendance();
    captureGps();
    return () => {
      gpsSessionRef.current?.cancel();
    };
  }, [loadAttendance, captureGps]);

  const todayRecord = data?.today_record;
  const isCheckedIn = Boolean(todayRecord && !todayRecord.check_out_time);

  useEffect(() => {
    if (!isCheckedIn || !todayRecord?.check_in_time) return undefined;
    setElapsed(formatDuration(todayRecord.check_in_time));
    const interval = setInterval(() => {
      setElapsed(formatDuration(todayRecord.check_in_time));
    }, 1000);
    return () => clearInterval(interval);
  }, [isCheckedIn, todayRecord?.check_in_time]);

  const activeSite = useMemo(() => {
    return (data?.assigned_sites || []).find((s) => s.name === selectedSite) || null;
  }, [data?.assigned_sites, selectedSite]);

  const liveDistanceM = useMemo(() => {
    if (!coords || !activeSite) return null;
    return Math.round(haversineMeters(coords.lat, coords.lng, activeSite.latitude, activeSite.longitude));
  }, [coords, activeSite]);

  const withinGeofence =
    liveDistanceM !== null && activeSite ? liveDistanceM <= Number(activeSite.geofence_radius_m || 150) : null;

  const handleSelfieChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setSelfie(String(reader.result || ''));
    };
    reader.readAsDataURL(file);
  };

  const handleCheckIn = async () => {
    if (!selectedSite) {
      toast.error('Please select a project site.');
      return;
    }
    if (!coords) {
      toast.error('Waiting for GPS coordinates. Please refresh GPS.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await callMethod('workforce_management.api.attendance.check_in', {
        site: selectedSite,
        latitude: coords.lat,
        longitude: coords.lng,
        selfie: selfie || null,
      });
      setSelfie('');
      if (res.is_geofence_flagged) {
        toast.warning(
          `Checked in (${Math.round(res.check_in_distance_m)}m from site). Flagged for supervisor review.`
        );
      } else {
        toast.success(`Checked in within geofence (${Math.round(res.check_in_distance_m)}m).`);
      }
      await loadAttendance();
    } catch (err) {
      toast.error(err.message || 'Check-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  const initiateCheckOut = async () => {
    setSubmitting(true);
    try {
      const warnRes = await callMethod('workforce_management.api.attendance.get_checkout_warnings');
      if (warnRes?.has_warning) {
        setCheckoutModal(warnRes);
        setSubmitting(false);
        return;
      }
      await performCheckOut();
    } catch {
      await performCheckOut();
    }
  };

  const performCheckOut = async () => {
    setCheckoutModal(null);
    setSubmitting(true);
    try {
      const res = await callMethod('workforce_management.api.attendance.check_out', {
        attendance_name: todayRecord?.name,
        latitude: coords?.lat ?? null,
        longitude: coords?.lng ?? null,
        selfie: selfie || null,
      });
      setSelfie('');
      toast.success(`Checked out! Total hours: ${res.total_working_hours} hrs`);
      await loadAttendance();
    } catch (err) {
      toast.error(err.message || 'Check-out failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!data?.employee) {
    return (
      <Card>
        <CardContent className="p-6">
          <EmptyState
            icon={MapPin}
            title="No Employee Profile Linked"
            description="Your user account is not linked to a WF Employee record. Field check-in requires an active employee profile."
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      {/* Live Shift & Check-In Card */}
      <Card className="overflow-hidden">
        <div className="bg-[#0F172A] text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">
              {isCheckedIn ? 'Active Shift Running' : 'Field Attendance'}
            </p>
            <h1 className="text-xl font-bold mt-1">{data.employee.full_name}</h1>
            <p className="text-xs font-mono-num text-slate-400 mt-0.5">{data.employee.employee_code}</p>
          </div>
          {isCheckedIn ? (
            <div className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-right">
              <p className="text-[11px] text-emerald-300 font-medium">Shift Duration</p>
              <p className="text-2xl font-bold font-mono-num text-white">{elapsed}</p>
            </div>
          ) : (
            <Badge tone="slate">Not Checked In</Badge>
          )}
        </div>

        <CardContent className="p-5 sm:p-6 space-y-5">
          {/* Site Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Project Site
            </label>
            <Select
              value={selectedSite}
              disabled={isCheckedIn}
              onChange={(e) => setSelectedSite(e.target.value)}
            >
              {(data.assigned_sites || []).map((s) => (
                <option key={s.name} value={s.name}>
                  {s.site_name} ({s.geofence_radius_m}m radius)
                </option>
              ))}
            </Select>
          </div>

          {/* GPS Status & Distance Pill */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <Navigation className="h-4 w-4 text-[#4F46E5]" />
                <span>Live GPS Location</span>
              </div>
              <div className="flex items-center gap-2">
                {locating && coords && (
                  <button
                    type="button"
                    onClick={() => gpsSessionRef.current?.useBestNow()}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                  >
                    Use Current Fix
                  </button>
                )}
                <button
                  type="button"
                  onClick={captureGps}
                  disabled={locating}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#4F46E5] hover:underline cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${locating ? 'animate-spin' : ''}`} />
                  {locating ? 'Locking...' : 'Refresh GPS'}
                </button>
              </div>
            </div>

            {coords ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-mono-num text-slate-600">
                    {coords.lat.toFixed(6)}, {coords.lng.toFixed(6)}
                  </span>
                  <GpsAccuracyBadge accuracy={coords.accuracy} locating={locating} />
                </div>
                {liveDistanceM !== null && (
                  <Badge tone={withinGeofence ? 'emerald' : 'amber'} dot>
                    {withinGeofence
                      ? `Within Geofence (${liveDistanceM}m / ${activeSite?.geofence_radius_m}m)`
                      : `Outside Geofence (${liveDistanceM}m / ${activeSite?.geofence_radius_m}m)`}
                  </Badge>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-xs text-amber-700">
                {locating && <GpsAccuracyBadge accuracy={null} locating />}
                <span>{gpsError || (locating ? '' : 'Capturing GPS coordinates...')}</span>
              </div>
            )}

            {withinGeofence === false && !isCheckedIn && (
              <div className="flex items-start gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  {coords?.accuracy > 80
                    ? `Weak GPS signal (±${coords.accuracy}m) — step outdoors or tap Refresh GPS for a tighter lock. Check-in is still allowed, but will be flagged for supervisor review.`
                    : 'You are outside the permitted geofence radius. Check-in is still allowed, but will be flagged for supervisor review.'}
                </span>
              </div>
            )}
          </div>

          {/* Optional Selfie Capture */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Selfie Verification (Optional)
            </label>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                <Camera className="h-4 w-4 text-[#4F46E5]" />
                <span>{selfie ? 'Retake Selfie' : 'Capture / Upload Selfie'}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="user"
                  onChange={handleSelfieChange}
                  className="hidden"
                />
              </label>
              {selfie && (
                <div className="relative">
                  <img
                    src={selfie}
                    alt="Selfie preview"
                    className="h-12 w-12 rounded-lg object-cover border border-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => setSelfie('')}
                    className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-slate-900 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Action Button */}
          {!isCheckedIn ? (
            <Button
              type="button"
              loading={submitting}
              onClick={handleCheckIn}
              className="w-full h-12 text-sm"
            >
              <LogIn className="h-4 w-4 mr-2" />
              Check In Now
            </Button>
          ) : (
            <Button
              type="button"
              variant="danger"
              loading={submitting}
              onClick={initiateCheckOut}
              className="w-full h-12 text-sm"
            >
              <LogOut className="h-4 w-4 mr-2" />
              Check Out
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Recent Attendance History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#4F46E5]" />
            Recent Attendance History
          </CardTitle>
        </CardHeader>
        <CardContent>
          {(data.recent_records || []).length === 0 ? (
            <EmptyState
              icon={Clock}
              title="No attendance records yet"
              description="Your check-ins and working hours will appear here."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recent_records.map((rec) => (
                <div key={rec.name} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">{rec.site_name || rec.site}</span>
                      <span className="text-xs font-mono-num text-slate-500">{rec.attendance_date}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                      In: {rec.check_in_time ? String(rec.check_in_time).slice(11, 16) : '—'}
                      {' · '}
                      Out: {rec.check_out_time ? String(rec.check_out_time).slice(11, 16) : 'Active'}
                      {' · '}
                      Dist: {Math.round(rec.check_in_distance_m || 0)}m / {rec.permitted_radius_m}m
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {rec.total_working_hours > 0 && (
                      <span className="text-xs font-mono-num font-semibold text-slate-700">
                        {rec.total_working_hours} hrs
                      </span>
                    )}
                    {rec.is_geofence_flagged ? (
                      <Badge
                        tone={
                          rec.override_status === 'Approved'
                            ? 'emerald'
                            : rec.override_status === 'Rejected'
                              ? 'rose'
                              : 'amber'
                        }
                        dot
                      >
                        {rec.override_status}
                      </Badge>
                    ) : (
                      <Badge tone="emerald" dot>
                        <CheckCircle2 className="h-3 w-3 mr-1" />
                        On Site
                      </Badge>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pre-Checkout Warning Modal */}
      {checkoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Pre-Checkout Reminder</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Please review the following before ending your shift:
                </p>
              </div>
            </div>

            <ul className="space-y-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
              {(checkoutModal.warnings || []).map((w, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span>•</span>
                  <span>{w}</span>
                </li>
              ))}
            </ul>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setCheckoutModal(null)}>
                Stay Checked In
              </Button>
              <Button type="button" variant="danger" loading={submitting} onClick={performCheckOut}>
                Proceed with Check-Out
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
