import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useNavigate } from 'react-router-dom';
import { NAGPUR_CENTER, PILOT_AREAS } from '@/services/demoData';
import { useParkMind } from '@/services/ParkMindContext';
import { PARKING_STATUS_META } from '@/utils/parkingStatus';
import { LegalBadge, StatusBadge } from '@/components/common/StatusBadge';
import { DemoDataBanner } from '@/components/common/DemoDataBanner';
import type {
  LegalVerificationStatus,
  ParkingStatus,
  ParkingZone,
  PilotAreaId,
} from '@/types/parking';

const OSM_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'osm-tiles', type: 'raster', source: 'osm', minzoom: 0, maxzoom: 19 }],
};

export const AdminMapPage: React.FC = () => {
  const { zones } = useParkMind();
  const navigate = useNavigate();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);

  const [locality, setLocality] = useState<PilotAreaId | 'all'>('all');
  const [status, setStatus] = useState<ParkingStatus | 'all'>('all');
  const [vehicleType, setVehicleType] = useState<'all' | 'two_wheeler' | 'four_wheeler' | 'both'>('all');
  const [verification, setVerification] = useState<LegalVerificationStatus | 'all'>('all');
  const [timeRange, setTimeRange] = useState<'all' | '1h' | '24h' | '7d'>('all');
  const [selectedZone, setSelectedZone] = useState<ParkingZone | null>(zones[0] ?? null);

  const filtered = useMemo(() => {
    const now = Date.now();
    const maxAgeMs =
      timeRange === '1h'
        ? 3600 * 1000
        : timeRange === '24h'
        ? 24 * 3600 * 1000
        : timeRange === '7d'
        ? 7 * 24 * 3600 * 1000
        : null;

    return zones.filter((z) => {
      if (locality !== 'all' && z.areaId !== locality) return false;
      if (status !== 'all' && z.status !== status) return false;
      if (vehicleType !== 'all' && z.vehicleSupport !== vehicleType) return false;
      if (verification !== 'all' && z.legalStatus !== verification) return false;
      if (maxAgeMs !== null && z.lastUpdatedAtIso) {
        const age = now - new Date(z.lastUpdatedAtIso).getTime();
        if (age > maxAgeMs) return false;
      }
      return true;
    });
  }, [zones, locality, status, vehicleType, verification, timeRange]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: OSM_STYLE,
      center: NAGPUR_CENTER,
      zoom: 12.1,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    mapRef.current = map;
    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    filtered.forEach((z) => {
      const meta = PARKING_STATUS_META[z.status];
      const el = document.createElement('button');
      el.type = 'button';
      el.style.border = 'none';
      el.style.background = 'transparent';
      el.style.cursor = 'pointer';
      const isSelected = selectedZone?.id === z.id;
      el.innerHTML = `
        <div style="display:flex;align-items:center;gap:4px;padding:3px 7px;border-radius:6px;background:#fff;border:2px solid ${
          isSelected ? '#0B1E3D' : meta.markerHex
        };box-shadow:0 3px 10px rgba(15,23,42,0.22);font-family:Inter,sans-serif;font-size:11px;font-weight:700;color:#0F172A;">
          <span style="display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;border-radius:3px;background:${
            meta.markerHex
          };color:#fff;font-size:9px;">P</span>
          <span>${z.availableSlots}/${z.totalCapacity}</span>
        </div>
      `;
      el.addEventListener('click', () => {
        setSelectedZone(z);
        map.flyTo({ center: [z.longitude, z.latitude], zoom: 14.2, duration: 550 });
      });
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([z.longitude, z.latitude])
        .addTo(map);
      markersRef.current.push(marker);
    });
  }, [filtered, selectedZone?.id]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-navy-900">Admin Pilot Map</h1>
          <p className="text-xs text-slate-500">
            Municipal view across Sitabuldi, Mohan Nagar, Manewada, Civil Lines, and Jaripatka
          </p>
        </div>
        <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 tabular-nums">
          Showing {filtered.length} / {zones.length} zones
        </span>
      </div>

      <DemoDataBanner />

      {/* 5 Required Filters */}
      <div className="grid gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
            Locality
          </label>
          <select
            value={locality}
            onChange={(e) => {
              const val = e.target.value as PilotAreaId | 'all';
              setLocality(val);
              if (val === 'all') {
                mapRef.current?.flyTo({ center: NAGPUR_CENTER, zoom: 12.1 });
              } else {
                const area = PILOT_AREAS.find((a) => a.id === val);
                if (area) mapRef.current?.flyTo({ center: area.center, zoom: 13.8 });
              }
            }}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium"
          >
            <option value="all">All Localities</option>
            {PILOT_AREAS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
            Parking Status
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as ParkingStatus | 'all')}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium"
          >
            <option value="all">All Statuses</option>
            <option value="available">Available</option>
            <option value="occupied">Occupied</option>
            <option value="vacating_soon">Vacating Soon</option>
            <option value="unknown">Unknown</option>
            <option value="restricted">Restricted</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
            Vehicle Type
          </label>
          <select
            value={vehicleType}
            onChange={(e) =>
              setVehicleType(
                e.target.value as 'all' | 'two_wheeler' | 'four_wheeler' | 'both',
              )
            }
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium"
          >
            <option value="all">All Vehicle Types</option>
            <option value="both">Both (2W & 4W)</option>
            <option value="two_wheeler">2-Wheeler Only</option>
            <option value="four_wheeler">4-Wheeler Only</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
            Verification Status
          </label>
          <select
            value={verification}
            onChange={(e) =>
              setVerification(e.target.value as LegalVerificationStatus | 'all')
            }
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium"
          >
            <option value="all">All Verification</option>
            <option value="demo_verified">Verified (SIMULATED)</option>
            <option value="pending_review">Pending Review</option>
            <option value="suspended">Suspended / Restricted</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
            Time Range
          </label>
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value as 'all' | '1h' | '24h' | '7d')}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium"
          >
            <option value="all">All Time</option>
            <option value="1h">Updated Last 1 Hour</option>
            <option value="24h">Updated Last 24 Hours</option>
            <option value="7d">Updated Last 7 Days</option>
          </select>
        </div>
      </div>

      {/* Map + Selected Zone Inspector */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div
          ref={containerRef}
          className="h-[480px] overflow-hidden rounded-xl border border-slate-200 shadow-sm lg:col-span-8"
        />

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Selected Zone Inspector
          </h2>
          {selectedZone ? (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap gap-1.5">
                <StatusBadge status={selectedZone.status} compact />
                <LegalBadge status={selectedZone.legalStatus} />
              </div>
              <div>
                <p className="text-sm font-bold text-navy-900">{selectedZone.name}</p>
                <p className="font-mono text-[11px] text-slate-400">{selectedZone.code}</p>
              </div>
              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs tabular-nums">
                <p>
                  <strong>Locality:</strong> {selectedZone.areaName}
                </p>
                <p>
                  <strong>Free / Capacity:</strong> {selectedZone.availableSlots} /{' '}
                  {selectedZone.totalCapacity}
                </p>
                <p>
                  <strong>Vehicle Type:</strong> {selectedZone.vehicleSupport}
                </p>
                <p>
                  <strong>Permitted Hours:</strong> {selectedZone.operatingHours}
                </p>
                <p>
                  <strong>Entrance:</strong>{' '}
                  {selectedZone.safeEntranceLat?.toFixed(4)},{' '}
                  {selectedZone.safeEntranceLng?.toFixed(4)}
                </p>
                <p>
                  <strong>Updated:</strong> {selectedZone.lastUpdatedLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/admin/zones')}
                className="w-full rounded-lg bg-navy-900 py-2 text-xs font-semibold text-white hover:bg-navy-800"
              >
                Edit in Zone Management
              </button>
            </div>
          ) : (
            <p className="mt-4 text-xs text-slate-500">
              Click any marker on the map to inspect zone metadata.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
