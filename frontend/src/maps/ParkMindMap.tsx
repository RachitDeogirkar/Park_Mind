import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Bookmark,
  Bot,
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  ExternalLink,
  Loader2,
  Mic,
  Minus,
  Navigation,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Volume2,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { NAGPUR_CENTER, PILOT_AREAS } from '@/services/demoData';
import { useParkMind } from '@/services/ParkMindContext';
import {
  apiComputeRoute,
  apiInterpretVoice,
  type ApiRouteResponse,
} from '@/services/api';
import { speechProvider, type VoiceLangCode } from '@/services/speechProvider';
import type { ParkingStatus, ParkingZone, PilotAreaId } from '@/types/parking';
import { haversineDistanceKm, PARKING_STATUS_META } from '@/utils/parkingStatus';
import { LegalBadge, StatusBadge } from '@/components/common/StatusBadge';
import { AiAssistantDrawer } from '@/components/common/AiAssistantDrawer';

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
  layers: [
    {
      id: 'osm-tiles',
      type: 'raster',
      source: 'osm',
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

function createMarkerElement(zone: ParkingZone, isSelected: boolean): HTMLButtonElement {
  const meta = PARKING_STATUS_META[zone.status];
  const el = document.createElement('button');
  el.type = 'button';
  el.setAttribute('aria-label', `${zone.name} - ${meta.label}`);
  el.style.cursor = 'pointer';
  el.style.border = 'none';
  el.style.background = 'transparent';
  el.style.padding = '0';

  const statusSymbol =
    zone.status === 'available'
      ? '✓'
      : zone.status === 'occupied'
      ? '✕'
      : zone.status === 'vacating_soon'
      ? '◷'
      : zone.status === 'restricted'
      ? '⊘'
      : '?';

  const textBadge =
    zone.status === 'available'
      ? `${zone.availableSlots}`
      : zone.status === 'occupied'
      ? 'FULL'
      : zone.status === 'vacating_soon'
      ? 'SOON'
      : zone.status === 'restricted'
      ? 'RESTR'
      : 'STALE';

  el.innerHTML = `
    <div style="display:flex;flex-direction:column;align-items:center;transform:${
      isSelected ? 'scale(1.12) translateY(-2px)' : 'scale(1)'
    };transition:transform 0.16s ease;">
      <div style="
        display:flex;
        align-items:center;
        gap:4px;
        padding:3px 7px 3px 4px;
        border-radius:7px;
        background:#ffffff;
        border:2px solid ${isSelected ? '#0B1E3D' : meta.markerHex};
        box-shadow:0 4px 12px rgba(15,23,42,0.24);
        font-family:'Inter',system-ui,sans-serif;
        white-space:nowrap;
      ">
        <span style="
          display:inline-flex;
          align-items:center;
          justify-content:center;
          width:17px;
          height:17px;
          border-radius:4px;
          background:${meta.markerHex};
          color:#ffffff;
          font-size:10px;
          font-weight:800;
        ">P</span>
        <span style="
          font-size:11px;
          font-weight:700;
          color:#0F172A;
          font-variant-numeric:tabular-nums;
        ">${textBadge}</span>
        <span style="
          font-size:10px;
          font-weight:700;
          color:${meta.markerHex};
        ">${statusSymbol}</span>
      </div>
      <div style="
        width:0;
        height:0;
        border-left:5px solid transparent;
        border-right:5px solid transparent;
        border-top:6px solid ${isSelected ? '#0B1E3D' : meta.markerHex};
        margin-top:-1px;
      "></div>
    </div>
  `;
  return el;
}

interface ParkMindMapProps {
  heightClass?: string;
  initialAreaFilter?: PilotAreaId | 'all';
}

export const ParkMindMap: React.FC<ParkMindMapProps> = ({
  heightClass = 'h-[calc(100vh-3.25rem)]',
  initialAreaFilter = 'all',
}) => {
  const {
    zones,
    savedLocations,
    vacancyClaims,
    currentUserId,
    expressVacancyInterest,
    startDemoSession,
    reportZoneLeaving,
    toggleSaveZone,
    simulateLiveRefresh,
    pushToast,
  } = useParkMind();
  const navigate = useNavigate();

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const entranceMarkerRef = useRef<maplibregl.Marker | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [statusFilter, setStatusFilter] = useState<ParkingStatus | 'all'>('all');
  const [vehicleFilter, setVehicleFilter] = useState<
    'all' | 'two_wheeler' | 'four_wheeler'
  >('all');
  const [areaFilter, setAreaFilter] = useState<PilotAreaId | 'all'>(initialAreaFilter);
  const [maxDistanceKm, setMaxDistanceKm] = useState<number | 'all'>('all');
  const [verifiedOnly, setVerifiedOnly] = useState<boolean>(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(zones[0]?.id ?? null);
  const [panelExpanded, setPanelExpanded] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState<VoiceLangCode>('en-IN');
  const [transcriptPreview, setTranscriptPreview] = useState<string>('');
  const [voiceStatusMsg, setVoiceStatusMsg] = useState<string | null>(null);
  const [pendingVoiceAction, setPendingVoiceAction] = useState<{
    action: 'park_here' | 'im_leaving' | 'extend';
    transcript: string;
    zone: ParkingZone;
  } | null>(null);
  const [userCoords, setUserCoords] = useState<[number, number]>(NAGPUR_CENTER);
  const [routeTargetZone, setRouteTargetZone] = useState<ParkingZone | null>(null);
  const [activeRoute, setActiveRoute] = useState<ApiRouteResponse | null>(null);
  const [routingLoading, setRoutingLoading] = useState(false);

  const filteredZones = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return zones
      .map((z) => ({
        ...z,
        distanceKm: haversineDistanceKm(userCoords[1], userCoords[0], z.latitude, z.longitude),
      }))
      .filter((z) => {
        if (areaFilter !== 'all' && z.areaId !== areaFilter) return false;
        if (statusFilter !== 'all' && z.status !== statusFilter) return false;
        if (verifiedOnly && z.legalStatus !== 'demo_verified') return false;
        if (maxDistanceKm !== 'all' && (z.distanceKm ?? 0) > maxDistanceKm) return false;
        if (
          vehicleFilter !== 'all' &&
          z.vehicleSupport !== 'both' &&
          z.vehicleSupport !== vehicleFilter
        ) {
          return false;
        }
        if (q) {
          const hay = `${z.name} ${z.areaName} ${z.code} ${z.zoneType}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
  }, [zones, areaFilter, statusFilter, vehicleFilter, verifiedOnly, maxDistanceKm, searchQuery, userCoords]);

  const selectedZone = useMemo(
    () =>
      filteredZones.find((z) => z.id === selectedZoneId) ??
      zones.find((z) => z.id === selectedZoneId) ??
      filteredZones[0] ??
      null,
    [filteredZones, zones, selectedZoneId],
  );

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: OSM_STYLE,
      center: NAGPUR_CENTER,
      zoom: 12.2,
      attributionControl: { compact: true },
    });

    map.on('load', () => {
      setMapReady(true);
      map.addSource('demo-route', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'demo-route-line',
        type: 'line',
        source: 'demo-route',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': '#0F766E',
          'line-width': 4.5,
          'line-dasharray': [2, 1.5],
          'line-opacity': 0.92,
        },
      });
    });

    mapRef.current = map;

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      userMarkerRef.current?.remove();
      entranceMarkerRef.current?.remove();
      speechProvider.stop();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    filteredZones.forEach((zone) => {
      const el = createMarkerElement(zone, zone.id === selectedZone?.id);
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        setSelectedZoneId(zone.id);
        map.flyTo({ center: [zone.longitude, zone.latitude], zoom: 14.5, duration: 650 });
      });

      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([zone.longitude, zone.latitude])
        .addTo(map);
      markersRef.current.push(marker);
    });
  }, [filteredZones, selectedZone?.id]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource('demo-route') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;

    entranceMarkerRef.current?.remove();
    entranceMarkerRef.current = null;

    if (!activeRoute && !routeTargetZone) {
      src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    if (activeRoute) {
      src.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: activeRoute.geometry,
          },
        ],
      });
      const el = document.createElement('div');
      el.className =
        'rounded-md border-2 border-white bg-navy-900 px-1.5 py-0.5 text-[10px] font-bold text-teal-300 shadow-md';
      el.textContent = 'ENTRANCE';
      entranceMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([activeRoute.entrance_lng, activeRoute.entrance_lat])
        .addTo(map);
      return;
    }

    if (routeTargetZone) {
      const midLng = (userCoords[0] + routeTargetZone.longitude) / 2 + 0.002;
      const midLat = (userCoords[1] + routeTargetZone.latitude) / 2 + 0.0015;
      src.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [
                userCoords,
                [midLng, midLat],
                [routeTargetZone.longitude, routeTargetZone.latitude],
              ],
            },
          },
        ],
      });
    }
  }, [activeRoute, routeTargetZone, userCoords, mapReady]);

  const handleCurrentLocation = () => {
    if (!navigator.geolocation) {
      pushToast('Geolocation unavailable', 'Centered on Nagpur pilot hub', 'warning');
      mapRef.current?.flyTo({ center: NAGPUR_CENTER, zoom: 13 });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        setUserCoords(coords);
        if (mapRef.current) {
          userMarkerRef.current?.remove();
          const dot = document.createElement('div');
          dot.className =
            'h-3.5 w-3.5 rounded-full border-2 border-white bg-teal-600 shadow-md ring-4 ring-teal-500/30';
          userMarkerRef.current = new maplibregl.Marker({ element: dot })
            .setLngLat(coords)
            .addTo(mapRef.current);
          mapRef.current.flyTo({ center: coords, zoom: 13.8, duration: 750 });
        }
        pushToast('Location updated', 'Distances recalculated from your position', 'success');
      },
      () => {
        setUserCoords(NAGPUR_CENTER);
        mapRef.current?.flyTo({ center: NAGPUR_CENTER, zoom: 13, duration: 700 });
        pushToast(
          'Location permission declined',
          'Using Nagpur center coordinates for demo distances',
          'info',
        );
      },
      { timeout: 6000 },
    );
  };

  const runVoiceOrTextInterpretation = async (
    rawTranscript: string,
    lang: VoiceLangCode,
    speakOut: boolean,
  ) => {
    const text = rawTranscript.trim();
    if (!text) return;
    setTranscriptPreview(text);

    try {
      const res = await apiInterpretVoice(text, lang);
      setVoiceStatusMsg(res.spoken_reply);

      if (res.normalized_place) {
        setSearchQuery(res.normalized_place);
        const matchArea = PILOT_AREAS.find(
          (a) => a.name.toLowerCase() === res.normalized_place?.toLowerCase(),
        );
        if (matchArea) {
          setAreaFilter(matchArea.id);
        }
      }

      if (res.geocoded_lat !== null && res.geocoded_lng !== null) {
        mapRef.current?.flyTo({
          center: [res.geocoded_lng, res.geocoded_lat],
          zoom: 14,
          duration: 750,
        });
      }

      if (res.zones.length > 0) {
        setSelectedZoneId(String(res.zones[0].id));
      }

      if (speakOut) {
        speechProvider.speak(res.spoken_reply, lang);
      }

      if (res.requires_confirmation && res.proposed_action) {
        const target =
          (res.zones[0] && zones.find((z) => z.id === String(res.zones[0].id))) ||
          selectedZone;
        if (target) {
          setPendingVoiceAction({
            action: res.proposed_action,
            transcript: text,
            zone: target,
          });
        }
      }
    } catch {
      setVoiceStatusMsg(`Filtered locally for "${text}"`);
    }
  };

  const handleVoiceSearch = () => {
    if (listening) {
      speechProvider.stop();
      setListening(false);
      return;
    }

    if (!speechProvider.isRecognitionSupported()) {
      pushToast(
        'Voice recognition unavailable in this browser',
        'Typed search (English, Hindi, Marathi) continues working normally',
        'warning',
      );
      setVoiceStatusMsg(
        'Microphone speech recognition unavailable — type English, Hindi, or Marathi and press Enter.',
      );
      return;
    }

    setListening(true);
    setTranscriptPreview('');
    setVoiceStatusMsg(
      voiceLang === 'hi-IN'
        ? 'सुन रहा हूँ (Hindi)...'
        : voiceLang === 'mr-IN'
        ? 'ऐकत आहे (Marathi)...'
        : 'Listening (English)...',
    );

    let latestText = '';
    speechProvider.startListening(voiceLang, {
      onTranscript: (transcript, isFinal) => {
        latestText = transcript;
        setTranscriptPreview(transcript);
        if (isFinal && transcript.trim()) {
          runVoiceOrTextInterpretation(transcript, voiceLang, true);
        }
      },
      onError: (reason) => {
        setListening(false);
        setVoiceStatusMsg(`Voice input stopped: ${reason}`);
        pushToast('Voice capture stopped', reason, 'warning');
      },
      onEnd: () => {
        setListening(false);
        if (latestText.trim()) {
          runVoiceOrTextInterpretation(latestText, voiceLang, true);
        }
      },
    });
  };

  const handleSelectArea = (areaId: PilotAreaId | 'all') => {
    setAreaFilter(areaId);
    if (areaId === 'all') {
      mapRef.current?.flyTo({ center: NAGPUR_CENTER, zoom: 12.2, duration: 650 });
      return;
    }
    const found = PILOT_AREAS.find((a) => a.id === areaId);
    if (found) {
      mapRef.current?.flyTo({ center: found.center, zoom: 14, duration: 700 });
    }
  };

  const handlePreviewRoute = async (zone: ParkingZone) => {
    if (zone.status === 'restricted' || zone.legalStatus === 'suspended') {
      pushToast(
        'Navigation blocked',
        'Cannot route to restricted or unverified parking zones',
        'warning',
      );
      return;
    }

    setSelectedZoneId(zone.id);
    setRouteTargetZone(zone);
    setRoutingLoading(true);

    try {
      if (/^\d+$/.test(zone.id)) {
        const route = await apiComputeRoute(Number(zone.id), userCoords[1], userCoords[0]);
        setActiveRoute(route);
        mapRef.current?.flyTo({
          center: [route.entrance_lng, route.entrance_lat],
          zoom: 14,
          duration: 750,
        });
        pushToast(
          `Route ready (${route.route_source === 'osrm' ? 'OSRM' : 'Fallback'})`,
          `${route.distance_km} km · ~${route.duration_minutes} mins to entrance`,
          'success',
        );
      } else {
        setActiveRoute(null);
        mapRef.current?.flyTo({
          center: [zone.longitude, zone.latitude],
          zoom: 13.8,
          duration: 700,
        });
      }
    } catch (err) {
      setRouteTargetZone(null);
      setActiveRoute(null);
      pushToast(
        'Navigation blocked',
        err instanceof Error ? err.message : 'Unable to compute route',
        'warning',
      );
    } finally {
      setRoutingLoading(false);
    }
  };

  const areaSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return PILOT_AREAS;
    return PILOT_AREAS.filter((a) => a.name.toLowerCase().includes(q));
  }, [searchQuery]);

  return (
    <div className={`relative w-full overflow-hidden bg-slate-200 ${heightClass}`}>
      <div ref={mapContainerRef} className="h-full w-full" />

      {/* Top Floating Search & Filter Controls */}
      <div className="pointer-events-none absolute left-0 right-0 top-0 z-20 p-3 sm:p-4">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runVoiceOrTextInterpretation(searchQuery, voiceLang, false);
            }}
            className="pointer-events-auto relative flex items-center gap-1.5 rounded-xl border border-slate-300/90 bg-white p-1.5 pl-3 shadow-md"
          >
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Sitabuldi, सीताबर्डी, or press Mic..."
              className="w-full bg-transparent text-xs font-medium text-navy-900 placeholder:text-slate-400 outline-none sm:text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setTranscriptPreview('');
                  setVoiceStatusMsg(null);
                }}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-navy-900"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <select
              value={voiceLang}
              onChange={(e) => setVoiceLang(e.target.value as VoiceLangCode)}
              aria-label="Voice language"
              className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] font-semibold text-navy-900"
            >
              <option value="en-IN">EN</option>
              <option value="hi-IN">HI</option>
              <option value="mr-IN">MR</option>
            </select>
            <button
              type="button"
              onClick={handleVoiceSearch}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${
                listening
                  ? 'animate-pulse bg-rose-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-navy-900'
              }`}
              aria-label="Voice destination search"
              title="Voice Search (English / Hindi / Marathi)"
            >
              <Mic className="h-4 w-4" />
            </button>
            <div className="h-5 w-px bg-slate-200" />
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition ${
                filtersOpen ||
                statusFilter !== 'all' ||
                vehicleFilter !== 'all' ||
                maxDistanceKm !== 'all' ||
                verifiedOnly
                  ? 'bg-navy-900 text-white'
                  : 'text-navy-900 hover:bg-slate-100'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Filter</span>
            </button>
          </form>

          {(listening || transcriptPreview || voiceStatusMsg) && (
            <div className="pointer-events-auto flex items-center justify-between gap-2 rounded-xl border border-teal-200 bg-white/95 px-3 py-2 text-xs shadow-md">
              <div className="min-w-0 flex-1">
                {transcriptPreview && (
                  <p className="truncate font-semibold text-navy-900">
                    Transcript: “{transcriptPreview}”
                  </p>
                )}
                {voiceStatusMsg && (
                  <p className="flex items-center gap-1.5 text-[11px] text-teal-800">
                    <Volume2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{voiceStatusMsg}</span>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setTranscriptPreview('');
                  setVoiceStatusMsg(null);
                }}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
                aria-label="Dismiss voice banner"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {searchFocused && areaSuggestions.length > 0 && (
            <div className="pointer-events-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
              <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Nagpur Pilot Corridors
              </p>
              <div className="grid gap-0.5 sm:grid-cols-2">
                {areaSuggestions.map((area) => (
                  <button
                    key={area.id}
                    type="button"
                    onClick={() => {
                      setSearchQuery(area.name);
                      handleSelectArea(area.id);
                    }}
                    className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-slate-100"
                  >
                    <div>
                      <p className="font-semibold text-navy-900">{area.name}</p>
                      <p className="text-[11px] text-slate-500">{area.description}</p>
                    </div>
                    <Compass className="h-3.5 w-3.5 shrink-0 text-teal-700" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Area Chips */}
          <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => handleSelectArea('all')}
              className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold shadow-sm transition ${
                areaFilter === 'all'
                  ? 'border-navy-900 bg-navy-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              All Nagpur
            </button>
            {PILOT_AREAS.map((area) => (
              <button
                key={area.id}
                type="button"
                onClick={() => handleSelectArea(area.id)}
                className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold shadow-sm transition ${
                  areaFilter === area.id
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {area.name}
              </button>
            ))}
          </div>

          {filtersOpen && (
            <div className="pointer-events-auto rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Availability Status
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'available', label: 'Available (Green)' },
                        { id: 'vacating_soon', label: 'Vacating Soon (Orange)' },
                        { id: 'occupied', label: 'Occupied / Full (Red)' },
                        { id: 'unknown', label: 'Unknown / Stale (Grey)' },
                        { id: 'restricted', label: 'Restricted (Purple)' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStatusFilter(opt.id)}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
                          statusFilter === opt.id
                            ? 'border-navy-900 bg-navy-900 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Vehicle Class
                  </p>
                  <div className="flex gap-1.5">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'two_wheeler', label: '2-Wheeler' },
                        { id: 'four_wheeler', label: '4-Wheeler' },
                      ] as const
                    ).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setVehicleFilter(v.id)}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
                          vehicleFilter === v.id
                            ? 'border-teal-700 bg-teal-700 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Max Distance
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'all', label: 'Any' },
                        { id: 1, label: '≤ 1 km' },
                        { id: 3, label: '≤ 3 km' },
                        { id: 5, label: '≤ 5 km' },
                        { id: 10, label: '≤ 10 km' },
                      ] as const
                    ).map((d) => (
                      <button
                        key={String(d.id)}
                        type="button"
                        onClick={() => setMaxDistanceKm(d.id)}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
                          maxDistanceKm === d.id
                            ? 'border-navy-900 bg-navy-900 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-end">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-navy-900">
                    <input
                      type="checkbox"
                      checked={verifiedOnly}
                      onChange={(e) => setVerifiedOnly(e.target.checked)}
                      className="h-3.5 w-3.5 accent-teal-600"
                    />
                    Verified-only results
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Map Utility Stack */}
      <div className="pointer-events-auto absolute right-3 top-28 z-20 flex flex-col gap-2 sm:right-4">
        <div className="flex flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-md">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn({ duration: 220 })}
            className="flex h-9 w-9 items-center justify-center border-b border-slate-200 text-navy-900 hover:bg-slate-50"
            aria-label="Zoom in"
            title="Zoom in"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut({ duration: 220 })}
            className="flex h-9 w-9 items-center justify-center border-b border-slate-200 text-navy-900 hover:bg-slate-50"
            aria-label="Zoom out"
            title="Zoom out"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setRouteTargetZone(null);
              mapRef.current?.flyTo({ center: NAGPUR_CENTER, zoom: 12.2, duration: 650 });
            }}
            className="flex h-9 w-9 items-center justify-center text-slate-700 hover:bg-slate-50"
            aria-label="Reset map center"
            title="Reset Nagpur View"
          >
            <Compass className="h-4 w-4 text-teal-700" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleCurrentLocation}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 bg-white text-navy-900 shadow-md hover:bg-slate-50"
          aria-label="Current location"
          title="Current Location"
        >
          <Crosshair className="h-4 w-4 text-teal-700" />
        </button>

        <button
          type="button"
          onClick={simulateLiveRefresh}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 bg-white text-navy-900 shadow-md hover:bg-slate-50"
          aria-label="Refresh simulated telemetry"
          title="Refresh Telemetry"
        >
          <RefreshCw className="h-4 w-4 text-slate-700" />
        </button>

        <button
          type="button"
          onClick={() => setAiOpen(true)}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-navy-950 bg-navy-900 text-teal-300 shadow-lg hover:bg-navy-800"
          aria-label="Open Parking Assistant"
          title="Parking Assistant"
        >
          <Bot className="h-5 w-5" />
        </button>
      </div>

      {/* Bottom Parking Results Sheet */}
      <div className="pointer-events-none absolute bottom-3 left-0 right-0 z-20 px-3 sm:px-4">
        <div className="pointer-events-auto mx-auto max-w-3xl overflow-hidden rounded-xl border border-slate-300 bg-white shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/90 px-3.5 py-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-bold text-navy-900 tabular-nums">
                {filteredZones.length} Demo Zone{filteredZones.length === 1 ? '' : 's'}
              </span>
              <div className="hidden items-center gap-2.5 text-[11px] font-medium text-slate-500 sm:flex">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-emerald-600" /> Open
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-orange-600" /> Soon
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-red-600" /> Full
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-slate-500" /> Stale
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-purple-600" /> Restricted
                </span>
              </div>
              {(routeTargetZone || activeRoute) && (
                <button
                  type="button"
                  onClick={() => {
                    setRouteTargetZone(null);
                    setActiveRoute(null);
                  }}
                  className="inline-flex items-center gap-1 rounded border border-teal-300 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800"
                >
                  Clear Route <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setPanelExpanded((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-900 hover:bg-slate-50"
            >
              {panelExpanded ? (
                <>
                  Collapse <ChevronDown className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  All Zones <ChevronUp className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>

          {filteredZones.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500">
              No simulated zones match the selected filters.
            </div>
          ) : panelExpanded ? (
            <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto">
              {filteredZones.map((zone) => {
                const isSaved = savedLocations.some((s) => s.zoneId === zone.id);
                const isSelected = selectedZone?.id === zone.id;
                return (
                  <div
                    key={zone.id}
                    onClick={() => {
                      setSelectedZoneId(zone.id);
                      mapRef.current?.flyTo({
                        center: [zone.longitude, zone.latitude],
                        zoom: 14.5,
                        duration: 550,
                      });
                    }}
                    className={`flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 transition ${
                      isSelected ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-xs font-bold text-navy-900">
                          {zone.name}
                        </p>
                        <StatusBadge status={zone.status} compact />
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                        {zone.areaName} · {zone.distanceKm} km ·{' '}
                        {zone.vehicleSupport === 'both'
                          ? '2W & 4W'
                          : zone.vehicleSupport === 'two_wheeler'
                          ? '2-Wheeler'
                          : '4-Wheeler'}{' '}
                        ·{' '}
                        <span className="font-semibold text-navy-900">
                          {zone.availableSlots}/{zone.totalCapacity} free
                        </span>{' '}
                        · {zone.lastUpdatedLabel} · 30m est. {zone.aiPredictedOccupancy30m}% (
                        {zone.aiConfidencePct}% conf.)
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSaveZone(zone);
                        }}
                        className={`rounded-md border p-1.5 ${
                          isSaved
                            ? 'border-teal-300 bg-teal-50 text-teal-700'
                            : 'border-slate-200 bg-white text-slate-500 hover:text-navy-900'
                        }`}
                        aria-label="Save zone"
                      >
                        <Bookmark className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/driver/zones/${zone.id}`);
                        }}
                        className="rounded-md bg-navy-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-navy-800"
                      >
                        Details
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            selectedZone && (
              <div className="flex flex-col justify-between gap-3 px-3.5 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h4 className="truncate text-sm font-bold text-navy-900">
                      {selectedZone.name}
                    </h4>
                    <StatusBadge status={selectedZone.status} compact />
                    <LegalBadge status={selectedZone.legalStatus} />
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-slate-600 tabular-nums sm:grid-cols-3">
                    <span>
                      <strong className="text-navy-900">Free / Cap:</strong>{' '}
                      {selectedZone.availableSlots} / {selectedZone.totalCapacity}
                    </span>
                    <span>
                      <strong className="text-navy-900">Vehicle:</strong>{' '}
                      {selectedZone.vehicleSupport === 'both'
                        ? 'Car & 2-Wheeler'
                        : selectedZone.vehicleSupport === 'two_wheeler'
                        ? '2-Wheeler'
                        : '4-Wheeler'}
                    </span>
                    <span>
                      <strong className="text-navy-900">Distance:</strong>{' '}
                      {selectedZone.distanceKm} km
                    </span>
                    <span>
                      <strong className="text-navy-900">Updated:</strong>{' '}
                      {selectedZone.lastUpdatedLabel}
                    </span>
                    <span>
                      <strong className="text-navy-900">30m Load:</strong>{' '}
                      <span className="font-semibold text-teal-700">
                        {selectedZone.aiPredictedOccupancy30m}%
                      </span>
                    </span>
                    <span>
                      <strong className="text-navy-900">Confidence:</strong>{' '}
                      {selectedZone.aiConfidencePct}%
                    </span>
                  </div>
                  {activeRoute && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-[11px] text-navy-900">
                      <span className="tabular-nums">
                        <strong>Entrance Route ({activeRoute.route_source === 'osrm' ? 'OSRM' : 'Fallback'}):</strong>{' '}
                        {activeRoute.distance_km} km · ~{activeRoute.duration_minutes} mins ·{' '}
                        <span className="text-slate-600">{activeRoute.access_safety_notice}</span>
                      </span>
                      <div className="flex items-center gap-2">
                        <a
                          href={activeRoute.google_maps_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-teal-800 underline"
                        >
                          Google Maps <ExternalLink className="h-3 w-3" />
                        </a>
                        <a
                          href={activeRoute.osm_directions_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-navy-900 underline"
                        >
                          OSM <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  )}
                  {(() => {
                    const activeClaim = vacancyClaims.find(
                      (c) => c.zoneId === selectedZone.id && c.status === 'active',
                    );
                    if (!activeClaim) return null;
                    const isOwner =
                      currentUserId !== null
                        ? activeClaim.userId === currentUserId
                        : activeClaim.userId === 0;
                    return (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-[11px] text-orange-950">
                        <span>
                          <strong>Exit Signal:</strong> ~{activeClaim.estimatedWindowMinutes}m
                          window · {activeClaim.interestedCount} interested ·{' '}
                          <span className="font-medium">Not a guaranteed reservation</span>
                        </span>
                        {!isOwner && (
                          <button
                            type="button"
                            disabled={activeClaim.userHasInterest}
                            onClick={() => expressVacancyInterest(activeClaim.id)}
                            className="rounded bg-navy-900 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-navy-800 disabled:bg-teal-700"
                          >
                            {activeClaim.userHasInterest ? 'Interested' : 'Express Interest'}
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => toggleSaveZone(selectedZone)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                      savedLocations.some((s) => s.zoneId === selectedZone.id)
                        ? 'border-teal-300 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    Save
                  </button>
                  <button
                    type="button"
                    disabled={routingLoading}
                    onClick={() => handlePreviewRoute(selectedZone)}
                    className="inline-flex items-center gap-1 rounded-lg border border-teal-600 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-60"
                  >
                    {routingLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Navigation className="h-3.5 w-3.5" />
                    )}
                    Route
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/driver/zones/${selectedZone.id}`)}
                    className="rounded-lg bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
                  >
                    Details
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      </div>

      {pendingVoiceAction && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-floating">
            <h3 className="text-sm font-bold text-navy-900">
              Confirm Voice Parking Command
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Heard: “{pendingVoiceAction.transcript}”
            </p>
            <p className="mt-1.5 text-xs font-semibold text-navy-900">
              Action: {pendingVoiceAction.action.replace('_', ' ')} at{' '}
              {pendingVoiceAction.zone.name}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingVoiceAction(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const { action, zone } = pendingVoiceAction;
                  setPendingVoiceAction(null);
                  try {
                    if (action === 'park_here') {
                      await startDemoSession(zone, '4-Wheeler', 60);
                    } else if (action === 'im_leaving') {
                      await reportZoneLeaving(zone, '4-Wheeler', 10);
                    } else {
                      navigate(`/driver/zones/${zone.id}`);
                    }
                  } catch {
                    // Toast handled by context
                  }
                }}
                className="rounded-lg bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                Confirm Action
              </button>
            </div>
          </div>
        </div>
      )}

      <AiAssistantDrawer
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        userCoords={userCoords}
        selectedZoneId={selectedZone?.id}
        onSelectZone={(zoneId) => {
          const z = zones.find((item) => item.id === zoneId);
          setSelectedZoneId(zoneId);
          if (z) {
            mapRef.current?.flyTo({
              center: [z.longitude, z.latitude],
              zoom: 14.5,
              duration: 700,
            });
          }
        }}
      />
    </div>
  );
};
