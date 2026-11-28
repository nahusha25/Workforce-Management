import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Circle, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Crosshair, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui';
import { GpsAccuracyBadge } from '@/components/GpsAccuracyBadge';
import { sampleBestGpsPosition } from '@/utils/geolocation';

// Fix Leaflet default marker icon in Vite builds
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

function MapClickHandler({ onPick }) {
  useMapEvents({
    click(e) {
      onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    },
  });
  return null;
}

function RecenterMap({ lat, lng }) {
  const map = useMap();
  useEffect(() => {
    if (lat && lng) {
      map.panTo([lat, lng], { animate: true });
    }
  }, [lat, lng, map]);
  return null;
}

export function SiteLocationPicker({ latitude, longitude, radiusMeters = 150, onChange }) {
  const lat = Number(latitude) || 12.971599;
  const lng = Number(longitude) || 77.594566;
  const radius = Math.max(10, Number(radiusMeters) || 150);
  const markerRef = useRef(null);
  const gpsSessionRef = useRef(null);

  const [locating, setLocating] = useState(false);
  const [accuracy, setAccuracy] = useState(null);

  useEffect(() => {
    return () => {
      gpsSessionRef.current?.cancel();
    };
  }, []);

  const handleManualPick = (newLat, newLng) => {
    setAccuracy(null);
    onChange(newLat, newLng);
  };

  const eventHandlers = useMemo(
    () => ({
      dragend() {
        const marker = markerRef.current;
        if (marker != null) {
          const pos = marker.getLatLng();
          setAccuracy(null);
          onChange(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
        }
      },
    }),
    [onChange]
  );

  const handleUseMyLocation = async () => {
    gpsSessionRef.current?.cancel();
    setLocating(true);
    setAccuracy(null);

    const session = sampleBestGpsPosition({
      targetAccuracy: 15,
      maxDurationMs: 8000,
      onUpdate: (fix) => {
        setAccuracy(fix.accuracy);
        onChange(fix.lat, fix.lng);
      },
    });
    gpsSessionRef.current = session;

    try {
      const best = await session.promise;
      if (!best) return;
      setAccuracy(best.accuracy);
      onChange(best.lat, best.lng);
      toast.success(`GPS locked (±${best.accuracy}m)`);
    } catch (err) {
      toast.error(err.message || 'Unable to retrieve your current location.');
    } finally {
      setLocating(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700">
          Interactive Geofence Map <span className="font-normal text-slate-400">(click or drag pin)</span>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <GpsAccuracyBadge accuracy={accuracy} locating={locating} />
          {locating && accuracy != null && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => gpsSessionRef.current?.useBestNow()}
            >
              Use Current Fix
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleUseMyLocation}
            disabled={locating}
          >
            <Crosshair className="h-3.5 w-3.5" />
            {accuracy != null ? 'Retry Lock' : 'Use Current GPS'}
          </Button>
        </div>
      </div>

      {!locating && accuracy != null && accuracy > 50 && (
        <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
          <span>
            Coarse GPS fix (±{accuracy}m) — drag the Leaflet pin onto the exact site entrance before saving.
          </span>
        </div>
      )}

      <div className="h-64 w-full rounded-xl overflow-hidden border border-slate-200 shadow-xs relative">
        <MapContainer center={[lat, lng]} zoom={16} scrollWheelZoom className="h-full w-full">
          <TileLayer
            attribution="&copy; OpenStreetMap contributors"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapClickHandler onPick={handleManualPick} />
          <RecenterMap lat={lat} lng={lng} />
          <Marker
            draggable
            eventHandlers={eventHandlers}
            position={[lat, lng]}
            ref={markerRef}
          />
          <Circle
            center={[lat, lng]}
            radius={radius}
            pathOptions={{
              color: '#4F46E5',
              fillColor: '#4F46E5',
              fillOpacity: 0.16,
              weight: 2,
            }}
          />
        </MapContainer>
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-500">
        <span className="font-mono-num">
          Pin: {lat.toFixed(6)}, {lng.toFixed(6)}
        </span>
        <span className="font-mono-num text-indigo-600 font-medium">
          Geofence Radius: {radius} m
        </span>
      </div>
    </div>
  );
}
