import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Camera, Clock, LogIn, LogOut, MapPin, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { readImage } from '@/lib/image';
import { cn } from '@/lib/utils';
import { Badge, Button, Card, CardHeader, CardTitle, EmptyState, Modal, Select, Skeleton } from '@/components/ui';
import { GeofenceRadar } from '@/components/GeofenceRadar';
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
      } else {
        setSelectedSite((current) => current || res?.assigned_sites?.[0]?.name || '');
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load attendance');
    } finally {
      setLoading(false);
    }
  }, []);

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
    if (!coords || !activeSite?.latitude || !activeSite?.longitude) return null;
    return Math.round(haversineMeters(coords.lat, coords.lng, activeSite.latitude, activeSite.longitude));
  }, [coords, activeSite]);

  const radiusM = Number(activeSite?.geofence_radius_m || 150);
  const withinGeofence = liveDistanceM !== null ? liveDistanceM <= radiusM : null;

  const handleSelfieChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setSelfie(await readImage(file, { maxSize: 960 }));
    } catch (err) {
      toast.error(err.message);
    }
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
      <div className="space-y-6 max-w-5xl mx-auto">
        <Skeleton className="h-96 w-full rounded-3xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (!data?.employee) {
    return (
      <Card>
        <EmptyState
          icon={MapPin}
          title="No employee profile linked"
          description="Your account is not linked to an employee record, so you cannot check in. Ask your administrator to link it."
        />
      </Card>
    );
  }

  const shiftDone = Boolean(todayRecord?.check_out_time);
  const weakSignal = coords?.accuracy > 80;

  let locationNote;
  if (withinGeofence === false && !isCheckedIn) {
    locationNote = weakSignal
      ? `Weak GPS signal (±${Math.round(coords.accuracy)} m). Step outdoors and refresh. You can still check in, and your supervisor will review it.`
      : 'You are outside the site boundary. You can still check in, and your supervisor will review it.';
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <section className="blueprint-soft rounded-3xl text-white overflow-hidden grid md:grid-cols-2">
        <div className="relative flex flex-col items-center justify-center px-6 pt-6 md:p-8">
          <GeofenceRadar
            coords={coords}
            site={activeSite}
            distance={liveDistanceM}
            radius={radiusM}
            inside={Boolean(withinGeofence)}
            locating={locating}
            className="w-full max-w-52 md:max-w-80"
          />
          <div className="mt-3 text-center min-h-16" aria-live="polite">
            {liveDistanceM !== null ? (
              <>
                <p className={cn('text-lg font-bold font-wide', withinGeofence ? 'text-hivis' : 'text-[#fcd34d]')}>
                  {withinGeofence ? 'You are on site' : 'Outside the boundary'}
                </p>
                <p className="text-sm text-white/70 font-mono-num mt-0.5">
                  {liveDistanceM.toLocaleString('en-IN')} m from centre, boundary {radiusM} m
                </p>
              </>
            ) : (
              <p className="text-sm text-white/75 max-w-64">
                {gpsError ||
                  (coords && activeSite ? 'This site has no map position set.' : 'Finding your position…')}
              </p>
            )}
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold text-white/70 mt-1">
            {coords && <span className="font-mono-num">GPS ±{Math.round(coords.accuracy)} m</span>}
            {locating && coords ? (
              <button
                type="button"
                onClick={() => gpsSessionRef.current?.useBestNow()}
                className="py-2 text-white hover:underline cursor-pointer"
              >
                Use this position
              </button>
            ) : (
              <button
                type="button"
                onClick={captureGps}
                disabled={locating}
                className="inline-flex items-center gap-1.5 py-2 text-white hover:underline cursor-pointer disabled:no-underline"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', locating && 'animate-spin')} />
                {locating ? 'Locating' : 'Refresh GPS'}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col p-6 md:p-8 md:border-l border-white/10">
          <p className="text-sm text-white/70">
            {data.employee.full_name} · <span className="font-mono-num">{data.employee.employee_code}</span>
          </p>
          <h1 className="mt-1 text-2xl font-bold font-wide">
            {isCheckedIn ? 'On shift' : shiftDone ? 'Shift finished' : 'Ready to check in'}
          </h1>
          <p
            className={cn(
              'mt-4 text-5xl lg:text-6xl font-extrabold font-wide font-mono-num tracking-[-0.03em] leading-none',
              !isCheckedIn && !shiftDone && 'hidden md:block'
            )}
          >
            {isCheckedIn ? (
              <span className="text-hivis">{elapsed}</span>
            ) : shiftDone ? (
              <>
                {todayRecord.total_working_hours}
                <span className="text-xl font-semibold text-white/65 tracking-normal"> hours</span>
              </>
            ) : (
              <span className="text-white/30">00:00:00</span>
            )}
          </p>
          {todayRecord?.check_in_time && (
            <p className="mt-3 text-sm text-white/70 font-mono-num">
              In at {String(todayRecord.check_in_time).slice(11, 16)}
              {shiftDone && `, out at ${String(todayRecord.check_out_time).slice(11, 16)}`}
            </p>
          )}

          <div className="mt-6 md:mt-auto pt-2 space-y-4">
            <div>
              <label htmlFor="site" className="block text-sm font-semibold text-white/85 mb-1.5">
                Site
              </label>
              <Select
                id="site"
                value={selectedSite}
                disabled={isCheckedIn}
                onChange={(e) => setSelectedSite(e.target.value)}
                className="h-12"
              >
                {(data.assigned_sites || []).length === 0 && <option value="">No active sites</option>}
                {isCheckedIn && !activeSite && (
                  <option value={selectedSite}>{todayRecord.site_name || selectedSite}</option>
                )}
                {(data.assigned_sites || []).map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.site_name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex items-center gap-3">
              <div className="relative shrink-0">
                <label
                  title={selfie ? 'Retake selfie' : 'Add a selfie (optional)'}
                  className="h-14 w-14 rounded-xl border border-white/25 flex flex-col items-center justify-center gap-0.5 overflow-hidden text-[11px] font-semibold text-white/80 hover:bg-white/8 focus-within:ring-2 focus-within:ring-hivis transition-colors cursor-pointer"
                >
                  {selfie ? (
                    <img src={selfie} alt="Your selfie" className="h-full w-full object-cover" />
                  ) : (
                    <>
                      <Camera className="h-5 w-5" />
                      Selfie
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    capture="user"
                    aria-label={selfie ? 'Retake selfie' : 'Add a selfie (optional)'}
                    onChange={handleSelfieChange}
                    className="sr-only"
                  />
                </label>
                {selfie && (
                  <button
                    type="button"
                    onClick={() => setSelfie('')}
                    aria-label="Remove selfie"
                    className="absolute -top-2 -right-2 h-6 w-6 rounded-full bg-hivis text-ink flex items-center justify-center cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {isCheckedIn ? (
                <Button
                  variant="danger"
                  size="lg"
                  icon={LogOut}
                  loading={submitting}
                  onClick={initiateCheckOut}
                  className="flex-1 h-14"
                >
                  Check out
                </Button>
              ) : (
                <Button
                  size="lg"
                  icon={LogIn}
                  loading={submitting}
                  disabled={!coords || !selectedSite}
                  onClick={handleCheckIn}
                  className="flex-1 h-14 bg-hivis text-ink shadow-none"
                >
                  {shiftDone ? 'Check in again' : 'Check in'}
                </Button>
              )}
            </div>

            {locationNote && (
              <p className="flex items-start gap-2.5 text-sm text-[#fde68a]">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
                {locationNote}
              </p>
            )}
          </div>
        </div>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Recent shifts</CardTitle>
        </CardHeader>
        {(data.recent_records || []).length === 0 ? (
          <EmptyState icon={Clock} title="No shifts yet" description="Your check-ins and hours will appear here." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.recent_records.map((rec) => {
              const date = new Date(`${rec.attendance_date}T00:00:00`);
              return (
                <li key={rec.name} className="px-5 sm:px-6 py-4 flex items-center gap-4">
                  <span className="h-12 w-12 rounded-xl bg-slate-100 flex flex-col items-center justify-center shrink-0">
                    <span className="text-base font-bold font-mono-num leading-none text-slate-900">{date.getDate()}</span>
                    <span className="text-[11px] text-slate-500 mt-0.5">
                      {date.toLocaleDateString('en-IN', { month: 'short' })}
                    </span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 truncate">{rec.site_name || rec.site}</p>
                    <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                      {rec.check_in_time ? String(rec.check_in_time).slice(11, 16) : '—'} to{' '}
                      {rec.check_out_time ? String(rec.check_out_time).slice(11, 16) : 'now'}
                      <span className="hidden sm:inline"> · {Math.round(rec.check_in_distance_m || 0)} m from centre</span>
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    {rec.total_working_hours > 0 && (
                      <span className="text-sm font-bold font-mono-num text-slate-900">{rec.total_working_hours} h</span>
                    )}
                    {rec.is_geofence_flagged ? (
                      <Badge
                        tone={{ Approved: 'emerald', Rejected: 'rose' }[rec.override_status] || 'amber'}
                        dot
                      >
                        {rec.override_status}
                      </Badge>
                    ) : (
                      <Badge tone="emerald" dot>
                        On site
                      </Badge>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Modal open={Boolean(checkoutModal)} onClose={() => setCheckoutModal(null)} title="Before you check out">
        <h3 className="text-lg font-bold text-slate-900">Before you check out</h3>
        <ul className="mt-4 space-y-2">
          {(checkoutModal?.warnings || []).map((w) => (
            <li key={w} className="flex items-start gap-2.5 text-sm text-slate-700">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              {w}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap justify-end gap-2 mt-6">
          <Button variant="secondary" onClick={() => setCheckoutModal(null)}>
            Stay on shift
          </Button>
          <Button variant="danger" loading={submitting} onClick={performCheckOut}>
            Check out anyway
          </Button>
        </div>
      </Modal>
    </div>
  );
}
