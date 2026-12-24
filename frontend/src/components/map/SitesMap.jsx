import React, { useEffect, useMemo } from 'react';
import { Circle, CircleMarker, MapContainer, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';

function FitToSites({ places }) {
  const map = useMap();
  useEffect(() => {
    if (places.length === 0) return;
    const bounds = L.latLngBounds(places.map((p) => [p.lat, p.lng]));
    map.fitBounds(bounds, { padding: [56, 56], maxZoom: 15, animate: false });
  }, [places, map]);
  return null;
}

/** Every site on one map with its check-in boundary. Sites at the same spot share a pin. */
export function SitesMap({ sites, onSelect }) {
  const places = useMemo(() => {
    const byPoint = new Map();
    for (const site of sites) {
      const lat = Number(site.latitude);
      const lng = Number(site.longitude);
      if (!lat || !lng) continue;
      const key = `${lat},${lng}`;
      if (!byPoint.has(key)) byPoint.set(key, { key, lat, lng, sites: [] });
      byPoint.get(key).sites.push(site);
    }
    return [...byPoint.values()];
  }, [sites]);

  if (places.length === 0) return null;

  return (
    <div className="h-64 sm:h-80 rounded-2xl overflow-hidden border border-slate-200/80 shadow-card">
      <MapContainer center={[places[0].lat, places[0].lng]} zoom={13} scrollWheelZoom={false} className="h-full w-full">
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitToSites places={places} />
        {places.map((place) => {
          const radius = Math.max(...place.sites.map((s) => Number(s.geofence_radius_m) || 0));
          const [first, ...others] = place.sites;
          return (
            <React.Fragment key={place.key}>
              <Circle
                center={[place.lat, place.lng]}
                radius={radius}
                interactive={false}
                pathOptions={{
                  color: '#1f4be8',
                  fillColor: '#1f4be8',
                  fillOpacity: 0.14,
                  weight: 1.5,
                  dashArray: '5 4',
                }}
              />
              <CircleMarker
                center={[place.lat, place.lng]}
                radius={8}
                pathOptions={{ color: '#ffffff', fillColor: '#1f4be8', fillOpacity: 1, weight: 3 }}
              >
                <Tooltip permanent direction="top" offset={[0, -10]} className="site-label">
                  {first.site_name}
                  {others.length > 0 && ` and ${others.length} more`}
                </Tooltip>
                <Popup>
                  <ul className="space-y-1 max-h-40 overflow-y-auto">
                    {place.sites.map((site) => (
                      <li key={site.name}>
                        <button
                          type="button"
                          onClick={() => onSelect(site)}
                          className="text-[13px] font-semibold text-[#1f4be8] hover:underline cursor-pointer"
                        >
                          {site.site_name}
                        </button>
                      </li>
                    ))}
                  </ul>
                </Popup>
              </CircleMarker>
            </React.Fragment>
          );
        })}
      </MapContainer>
    </div>
  );
}
