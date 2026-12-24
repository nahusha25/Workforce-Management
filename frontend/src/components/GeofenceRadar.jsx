import React from 'react';
import { cn } from '@/lib/utils';

const EARTH_M = 111320; // metres per degree of latitude
const BOUNDARY = 62; // drawn radius of the site boundary
const EDGE = 92;

/** Real distances inside the boundary; beyond it, distance is compressed so the marker stays in view. */
function plot(coords, site, distance, radius) {
  const dy = (coords.lat - site.latitude) * EARTH_M;
  const dx = (coords.lng - site.longitude) * EARTH_M * Math.cos((site.latitude * Math.PI) / 180);
  const ratio = distance / radius;
  const r = ratio <= 1 ? ratio * BOUNDARY : BOUNDARY + 8 + Math.min(1, Math.log10(ratio) / 2) * (EDGE - BOUNDARY - 8);
  const angle = Math.atan2(-dy, dx);
  return { x: Math.cos(angle) * r, y: Math.sin(angle) * r };
}

export function GeofenceRadar({ coords, site, distance, radius, inside, locating, className }) {
  const you = coords && site && distance !== null ? plot(coords, site, distance, radius) : null;
  const tone = inside ? '#D6FF3F' : '#FBBF24';

  return (
    <svg
      viewBox="-100 -100 200 200"
      className={cn('block', className)}
      role="img"
      aria-label={
        distance === null ? 'Finding your position' : `You are ${distance} metres from the site, boundary ${radius} metres`
      }
    >
      <defs>
        <linearGradient id="radar-sweep" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#6088FF" stopOpacity="0" />
          <stop offset="1" stopColor="#6088FF" stopOpacity="0.55" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="#95B1FF" strokeOpacity="0.2">
        <circle r="96" />
        <circle r="31" />
        <path d="M-96 0H96M0-96V96" />
      </g>
      <circle
        r={BOUNDARY}
        fill={inside ? '#D6FF3F' : '#3A67FB'}
        fillOpacity={inside ? 0.1 : 0.16}
        stroke={inside ? '#D6FF3F' : '#95B1FF'}
        strokeWidth="1.5"
        strokeDasharray="5 4"
        className="transition-all duration-500"
      />
      {locating && (
        <g className="animate-sweep" style={{ transformOrigin: '0 0' }}>
          <path d="M0 0L83-48A96 96 0 0 1 96 0Z" fill="url(#radar-sweep)" />
        </g>
      )}
      {Array.from({ length: 24 }).map((_, i) => (
        <path key={i} d="M0-96V-91" stroke="#95B1FF" strokeOpacity="0.5" transform={`rotate(${i * 15})`} />
      ))}
      <path d="M-5 0H5M0-5V5" stroke="#fff" strokeWidth="1.75" strokeLinecap="round" />
      {you && (
        <>
          <path d={`M0 0L${you.x} ${you.y}`} stroke={tone} strokeOpacity="0.6" strokeDasharray="2 3" />
          <g transform={`translate(${you.x} ${you.y})`}>
            <circle r="11" fill="none" stroke={tone} strokeWidth="1.5" className="animate-ping-ring" />
            <circle r="6" fill={tone} stroke="#0A1530" strokeWidth="2.5" />
          </g>
        </>
      )}
    </svg>
  );
}
