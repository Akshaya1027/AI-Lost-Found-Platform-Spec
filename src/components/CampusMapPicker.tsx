"use client";

import { MapPin } from "lucide-react";
import { CampusZone } from "@/lib/agents/types";

interface CampusMapPickerProps {
  zones: CampusZone[];
  selectedZoneId: string;
  latitude: number;
  longitude: number;
  onSelect: (zoneId: string, lat: number, lng: number, zoneName: string) => void;
}

/**
 * Interactive campus/venue zone & pin selector.
 * Maps normalized campus coordinates onto an interactive grid + quick zone dropdown.
 */
export function CampusMapPicker({
  zones,
  selectedZoneId,
  latitude,
  longitude,
  onSelect,
}: CampusMapPickerProps) {
  const minLat = 37.423;
  const maxLat = 37.4325;
  const minLng = -122.1745;
  const maxLng = -122.163;

  const toPercent = (lat: number, lng: number) => {
    const x = Math.max(5, Math.min(95, ((lng - minLng) / (maxLng - minLng)) * 100));
    const y = Math.max(8, Math.min(92, (1 - (lat - minLat) / (maxLat - minLat)) * 100));
    return { x, y };
  };

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = (e.clientX - rect.left) / rect.width;
    const yPct = (e.clientY - rect.top) / rect.height;
    const clickedLng = Number((minLng + xPct * (maxLng - minLng)).toFixed(5));
    const clickedLat = Number((maxLat - yPct * (maxLat - minLat)).toFixed(5));

    // Find closest zone
    let closest = zones[0];
    let bestDist = Infinity;
    for (const z of zones) {
      const d = Math.hypot(z.lat - clickedLat, z.lng - clickedLng);
      if (d < bestDist) {
        bestDist = d;
        closest = z;
      }
    }
    if (closest) {
      onSelect(closest.id, clickedLat, clickedLng, closest.name);
    }
  };

  const pin = toPercent(latitude, longitude);

  return (
    <div className="space-y-3">
      <div>
        <label className="mb-1.5 block text-sm font-medium text-slate-700">Campus / Venue Zone</label>
        <select
          value={selectedZoneId}
          onChange={(e) => {
            const z = zones.find((zone) => zone.id === e.target.value);
            if (z) onSelect(z.id, z.lat, z.lng, z.name);
          }}
          className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          {zones.map((z) => (
            <option key={z.id} value={z.id}>
              {z.name}
            </option>
          ))}
        </select>
      </div>

      <div
        onClick={handleMapClick}
        title="Click anywhere on the campus map to drop a precise pin"
        className="relative h-52 w-full cursor-crosshair overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-br from-slate-100 via-blue-50/40 to-emerald-50/40"
      >
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              "linear-gradient(to right, #cbd5e1 1px, transparent 1px), linear-gradient(to bottom, #cbd5e1 1px, transparent 1px)",
            backgroundSize: "28px 28px",
          }}
        />

        {zones.map((z) => {
          const pos = toPercent(z.lat, z.lng);
          const isSelected = z.id === selectedZoneId;
          return (
            <button
              key={z.id}
              type="button"
              onClick={(ev) => {
                ev.stopPropagation();
                onSelect(z.id, z.lat, z.lng, z.name);
              }}
              style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              className={`-translate-x-1/2 -translate-y-1/2 absolute rounded-full px-2.5 py-1 text-[11px] font-medium shadow-sm transition ${
                isSelected
                  ? "bg-blue-600 text-white ring-4 ring-blue-200"
                  : "bg-white/90 text-slate-700 hover:bg-white border border-slate-200"
              }`}
            >
              {z.name.split("&")[0].trim()}
            </button>
          );
        })}

        <div
          style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
          className="-translate-x-1/2 -translate-y-full pointer-events-none absolute z-10 flex flex-col items-center"
        >
          <MapPin className="h-7 w-7 fill-red-500 text-white drop-shadow" />
        </div>

        <div className="pointer-events-none absolute bottom-2 right-2 rounded bg-white/90 px-2 py-1 text-[11px] text-slate-600 shadow-sm">
          Pin: {latitude.toFixed(4)}, {longitude.toFixed(4)} (click map to adjust)
        </div>
      </div>
    </div>
  );
}
