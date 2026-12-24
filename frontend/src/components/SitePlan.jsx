import React from 'react';

const SITES = [
  { x: 540, y: 250, r: 118, label: 'R 150 m', crew: [[-34, -18], [12, 26], [44, -30], [-8, -52]] },
  { x: 190, y: 420, r: 84, label: 'R 100 m', crew: [[-20, 12], [26, -16], [4, 38]] },
  { x: 660, y: 560, r: 64, label: 'R 80 m', crew: [[-14, -10], [18, 14]] },
];

/** Drawn site plan: a feeder line linking three work sites, each with its check-in boundary and crew. */
export function SitePlan({ className }) {
  return (
    <svg viewBox="0 0 800 900" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true">
      <defs>
        <pattern id="hatch" width="8" height="8" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
          <path d="M0 0V8" stroke="#95B1FF" strokeOpacity="0.35" />
        </pattern>
        <radialGradient id="zone">
          <stop offset="0" stopColor="#3A67FB" stopOpacity="0.5" />
          <stop offset="1" stopColor="#3A67FB" stopOpacity="0.08" />
        </radialGradient>
      </defs>

      {/* Ground contours */}
      <g fill="none" stroke="#95B1FF" strokeOpacity="0.16">
        <path d="M-20 120C140 60 260 180 420 110S700 20 830 90" />
        <path d="M-20 170C150 110 250 230 410 160S690 80 830 140" />
        <path d="M-20 660C120 600 300 700 460 640S720 660 830 610" />
        <path d="M-20 710C130 650 310 750 470 690S730 710 830 660" />
        <path d="M-20 765C140 705 320 800 480 742S740 760 830 712" />
      </g>

      {/* Road */}
      <g fill="none" stroke="#95B1FF" strokeOpacity="0.3" strokeWidth="1.5">
        <path className="animate-draw" pathLength="1" d="M-20 565C180 545 300 470 395 390S560 95 600-20" />
        <path className="animate-draw" pathLength="1" d="M-20 595C190 575 320 495 418 410S592 105 632-20" />
        <path className="animate-draw" pathLength="1" d="M418 425C500 480 540 660 830 690" />
        <path className="animate-draw" pathLength="1" d="M440 400C530 450 570 625 830 655" />
      </g>

      {/* Structures */}
      <g stroke="#C1D1FF" strokeOpacity="0.6" fill="url(#hatch)">
        <path d="M498 196h58v34h38v52h-96z" />
        <path d="M148 380h66v26h22v44h-88z" />
        <path d="M628 536h52v44h-52z" />
        <path d="M70 230h70v48H70zM690 330h54v70h-54zM300 250h44v62h-44z" strokeOpacity="0.28" />
      </g>

      {/* Feeder line between the sites */}
      <path
        className="animate-draw"
        pathLength="1"
        d="M190 420 L330 372 L430 300 L540 250 L604 400 L660 560"
        fill="none"
        stroke="#D6FF3F"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <g fill="#0A1530" stroke="#D6FF3F" strokeWidth="2">
        <path d="M325 367h10v10h-10zM425 295h10v10h-10zM599 395h10v10h-10z" />
      </g>

      {SITES.map((site, i) => (
        <g key={site.label} transform={`translate(${site.x} ${site.y})`}>
          <circle r={site.r} fill="url(#zone)" />
          <circle r={site.r} fill="none" stroke="#95B1FF" strokeWidth="1.5" strokeDasharray="7 6" />
          <circle
            r={site.r * 0.6}
            fill="none"
            stroke="#6088FF"
            strokeWidth="1.5"
            className="animate-ping-ring"
            style={{ animationDelay: `${i * 0.8}s` }}
          />
          {/* Radius dimension */}
          <path d={`M0 0L${site.r * 0.82} ${-site.r * 0.57}`} stroke="#fff" strokeOpacity="0.6" />
          <text
            x={site.r * 0.82 + 10}
            y={-site.r * 0.57 - 4}
            fill="#fff"
            fillOpacity="0.8"
            fontSize="14"
            fontWeight="600"
          >
            {site.label}
          </text>
          <path d="M-6 0H6M0-6V6" stroke="#fff" strokeWidth="1.5" />
          {site.crew.map(([x, y]) => (
            <circle key={`${x}${y}`} cx={x} cy={y} r="4.5" fill="#D6FF3F" stroke="#0A1530" strokeWidth="2" />
          ))}
        </g>
      ))}
    </svg>
  );
}
