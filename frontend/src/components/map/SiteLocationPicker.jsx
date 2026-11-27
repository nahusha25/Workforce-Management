import React, { useEffect, useMemo, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Circle, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Crosshair } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui';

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

  const eventHandlers = useMemo(
    () => ({
      dragend() {
        const marker = markerRef.current;
        if (marker != null) {
          const pos = marker.getLatLng();
          onChange(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
        }
      },
    }),
    [onChange]
  );

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported by your browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChange(Number(pos.coords.latitude.toFixed(6)), Number(pos.coords.longitude.toFixed(6)));
        toast.success('Updated coordinates from device GPS');
      },
      () => toast.error('Unable to retrieve your current location.')
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-700">
          Interactive Geofence Map <span className="font-normal text-slate-400">(click or drag pin)</span>
        </span>
        <Button type="button" variant="secondary" size="sm" onClick={handleUseMyLocation}>
          <Crosshair className="h-3.5 w-3.5" />
          Use Current GPS
        </Button>
      </div>

      <div className="h-64 w-full rounded-xl overflow-hidden border border-slate-200 shadow-xs relative">
        <MapContainer center={[lat, lng]} zoom={16} scrollWheelZoom className="h-full w-full">
          <TileLayer
            attribution="&copy; OpenStreetMap contributors"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapClickHandler onPick={onChange} />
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
