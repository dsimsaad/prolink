import { MapPin,Navigation } from 'lucide-react';
import React from 'react';

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  title: string;
  label?: string;
  price?: string;
  urgency?: 'urgent' | 'today' | 'flexible';
  isHired?: boolean;
}

interface StylizedMapProps {
  city?: string;
  markers?: MapMarker[];
  showRoute?: boolean;
  routeEta?: string;
  showRadius?: boolean;
  radiusKm?: number;
  showDensityBubbles?: boolean;
  densityData?: { area: string; count: number; x: number; y: number }[];
  className?: string;
  height?: string | number;
  onMarkerClick?: (marker: MapMarker) => void;
}

export const StylizedMap: React.FC<StylizedMapProps> = ({
  city = 'Islamabad',
  markers = [],
  showRoute = false,
  routeEta = '18 mins',
  showRadius = false,
  radiusKm = 20,
  showDensityBubbles = false,
  densityData,
  className = '',
  height = 280,
  onMarkerClick
}) => {
  // Coords projected to a 600x380 SVG canvas
  return (
    <div
      className={`relative w-full overflow-hidden rounded-[10px] border border-[var(--border)] bg-[var(--surface-tint)] select-none ${className}`}
      style={{ height }}
    >
      <svg
        viewBox="0 0 600 380"
        className="w-full h-full"
        preserveAspectRatio="xMidYMid slice"
      >
        {/* Soft land texture */}
        <rect width="600" height="380" fill="var(--surface-tint)" />

        {/* Natural Water Body (e.g. Rawal Lake in Islamabad or Ravi River in Lahore) */}
        {city === 'Islamabad' ? (
          <path
            d="M 440,40 Q 480,90 490,140 T 540,210 T 590,240 L 600,240 L 600,0 L 410,0 Z"
            fill="var(--border)"
            stroke="var(--brand-soft-border)"
            strokeWidth="1.5"
          />
        ) : (
          <path
            d="M 0,60 Q 180,80 320,50 T 600,30 L 600,0 L 0,0 Z"
            fill="var(--border)"
            stroke="var(--brand-soft-border)"
            strokeWidth="1.5"
          />
        )}

        {/* Margalla Hills backdrop for Islamabad */}
        {city === 'Islamabad' && (
          <path
            d="M 0,25 Q 120,5 240,20 T 480,10 T 600,22 L 600,0 L 0,0 Z"
            fill="var(--brand-soft)"
            stroke="var(--brand-soft-border)"
            strokeWidth="1"
          />
        )}

        {/* Major arterial roads (White crisp bands with subtle border) */}
        <g stroke="var(--surface-white)" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round">
          {/* Main Highway / Expressway */}
          <line x1="40" y1="40" x2="560" y2="340" />
          {/* Jinnah Avenue / Main Boulevard */}
          <line x1="80" y1="360" x2="480" y2="30" />
          {/* 7th Avenue / Cross arteries */}
          <line x1="280" y1="20" x2="280" y2="360" />
          <line x1="180" y1="50" x2="180" y2="350" />
          <line x1="380" y1="30" x2="380" y2="360" />
          <line x1="60" y1="180" x2="540" y2="180" />
          <line x1="120" y1="260" x2="520" y2="260" />
        </g>

        {/* Road center lines */}
        <g stroke="var(--border)" strokeWidth="1.5" strokeDasharray="4,4">
          <line x1="40" y1="40" x2="560" y2="340" />
          <line x1="80" y1="360" x2="480" y2="30" />
          <line x1="280" y1="20" x2="280" y2="360" />
        </g>

        {/* Sector Grids & Labels */}
        <g className="text-[11px] font-medium fill-[var(--muted)] tracking-wider select-none">
          {city === 'Islamabad' ? (
            <>
              <text x="140" y="110">F-8</text>
              <text x="240" y="110">F-7</text>
              <text x="340" y="110">F-6</text>
              <text x="140" y="210">G-8</text>
              <text x="240" y="210">G-7</text>
              <text x="340" y="210">BLUE AREA</text>
              <text x="140" y="300">I-8</text>
              <text x="240" y="300">H-8</text>
              <text x="470" y="90" className="text-[10px] fill-[var(--brand-highlight)]">RAWAL LAKE</text>
              <text x="70" y="40" className="text-[10px] fill-[var(--brand-highlight)]">MARGALLA FOOTHILLS</text>
            </>
          ) : (
            <>
              <text x="140" y="120">GULBERG III</text>
              <text x="320" y="120">DHA PHASE 5</text>
              <text x="140" y="240">MODEL TOWN</text>
              <text x="320" y="240">CANTT</text>
              <text x="240" y="320">JOHAR TOWN</text>
            </>
          )}
        </g>

        {/* Travel radius circle (if enabled) */}
        {showRadius && (
          <g>
            <circle
              cx="260"
              cy="180"
              r="110"
              fill="var(--brand-soft)"
              fillOpacity="0.45"
              stroke="var(--brand-highlight)"
              strokeWidth="1.5"
              strokeDasharray="6,4"
            />
            <circle cx="260" cy="180" r="5" fill="var(--brand)" />
            <text x="270" y="176" className="text-[10px] font-semibold fill-[var(--brand)]">
              {radiusKm} km travel radius
            </text>
          </g>
        )}

        {/* Route Line & ETA Chip (Customer live tracking) */}
        {showRoute && (
          <g>
            {/* Pulsing route line */}
            <path
              d="M 175,220 Q 220,190 245,150 T 265,115"
              fill="none"
              stroke="var(--brand)"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M 175,220 Q 220,190 245,150 T 265,115"
              fill="none"
              stroke="var(--brand-soft-border)"
              strokeWidth="2"
              strokeDasharray="4,6"
              strokeLinecap="round"
            />

            {/* Moving Pro Marker */}
            <g transform="translate(205, 175)">
              <circle r="14" fill="var(--brand)" />
              <circle r="18" fill="var(--brand)" fillOpacity="0.25" className="animate-ping" />
              <path d="M -5,-5 L 5,0 L -5,5 Z" fill="var(--surface-white)" />
            </g>

            {/* Destination Pin (Customer home) */}
            <g transform="translate(265, 115)">
              <circle r="8" fill="var(--accent)" stroke="var(--surface-white)" strokeWidth="2" />
              <circle r="3" fill="var(--ink)" />
            </g>

            {/* Route ETA Floating Chip */}
            <g transform="translate(195, 135)">
              <rect
                x="0"
                y="0"
                width="82"
                height="24"
                rx="6"
                fill="var(--ink)"
                stroke="var(--border)"
                strokeWidth="1"
              />
              <text x="8" y="16" fill="var(--surface-white)" className="text-[11px] font-semibold">
                ETA {routeEta}
              </text>
            </g>
          </g>
        )}

        {/* Admin Density Bubbles (if enabled) */}
        {showDensityBubbles && (densityData || [
          { area: 'F-7 / F-8', count: 184, x: 210, y: 110 },
          { area: 'Blue Area', count: 142, x: 330, y: 170 },
          { area: 'I-8 / G-9', count: 96, x: 190, y: 250 },
          { area: 'DHA II / Bahria', count: 210, x: 440, y: 290 }
        ]).map((d, i) => (
          <g key={i} transform={`translate(${d.x}, ${d.y})`}>
            <circle
              r={24 + Math.min(30, d.count / 6)}
              fill="var(--brand)"
              fillOpacity="0.18"
              stroke="var(--brand)"
              strokeWidth="1.5"
            />
            <circle r="16" fill="var(--surface-white)" stroke="var(--brand)" strokeWidth="1" />
            <text x="0" y="4" textAnchor="middle" className="text-[11px] font-bold fill-[var(--ink)] tabular-nums">
              {d.count}
            </text>
            <text x="0" y="24" textAnchor="middle" className="text-[10px] font-medium fill-[var(--body)]">
              {d.area}
            </text>
          </g>
        ))}

        {/* Discrete Pins */}
        {markers.map((m, idx) => {
          // Normalize lat/lng or distribute across canvas
          const x = 120 + ((idx * 85) % 400);
          const y = 90 + ((idx * 65) % 240);
          const isUrgent = m.urgency === 'urgent';
          const pinColor = isUrgent ? 'var(--danger)' : m.urgency === 'today' ? 'var(--accent-dash)' : 'var(--brand)';

          return (
            <g
              key={m.id}
              transform={`translate(${x}, ${y})`}
              className="cursor-pointer group"
              onClick={() => onMarkerClick && onMarkerClick(m)}
            >
              <circle
                r="12"
                fill={pinColor}
                stroke="var(--surface-white)"
                strokeWidth="2"
                className="transition-transform group-hover:scale-125"
              />
              <circle r="4" fill="var(--surface-white)" />
              {m.price && (
                <g transform="translate(14, -10)">
                  <rect
                    x="0"
                    y="0"
                    width="62"
                    height="18"
                    rx="4"
                    fill="var(--surface-white)"
                    stroke="var(--border)"
                    strokeWidth="1"
                    className="shadow-xs"
                  />
                  <text x="6" y="13" className="text-[10px] font-bold fill-[var(--ink)] tabular-nums">
                    {m.price}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>

      {/* Floating map controls & city badge */}
      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2.5 py-1 bg-white/95 border border-[var(--border)] rounded-[6px] shadow-xs text-xs font-semibold text-[var(--ink)]">
        <MapPin className="w-3.5 h-3.5 text-[var(--brand)]" />
        <span>{city}, Pakistan</span>
      </div>

      {showRoute && (
        <div className="absolute bottom-2.5 right-2.5 flex items-center gap-2 px-3 py-1.5 bg-[var(--ink)] text-white rounded-[6px] shadow-xs text-xs font-medium">
          <Navigation className="w-3.5 h-3.5 text-[var(--brand-highlight)] animate-pulse" />
          <span>Live technician GPS dispatch</span>
        </div>
      )}
    </div>
  );
};
