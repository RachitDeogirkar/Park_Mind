import React, { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { NAGPUR_CENTER } from '@/services/demoData';
import type { ParkingZone } from '@/types/parking';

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

interface DemandHeatmapMapProps {
  zones: ParkingZone[];
  metricMode: 'current_occupancy' | 'predicted_30m';
}

export const DemandHeatmapMap: React.FC<DemandHeatmapMapProps> = ({
  zones,
  metricMode,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  const geojson = React.useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: zones.map((z) => {
        const occRatio =
          metricMode === 'current_occupancy'
            ? z.totalCapacity > 0
              ? (z.totalCapacity - z.availableSlots) / z.totalCapacity
              : 0.5
            : z.aiPredictedOccupancy30m / 100;

        return {
          type: 'Feature' as const,
          properties: {
            weight: Math.max(0.15, Math.min(1, occRatio)),
            name: z.name,
            pct: Math.round(occRatio * 100),
          },
          geometry: {
            type: 'Point' as const,
            coordinates: [z.longitude, z.latitude],
          },
        };
      }),
    }),
    [zones, metricMode],
  );

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: OSM_STYLE,
      center: NAGPUR_CENTER,
      zoom: 12.1,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

    map.on('load', () => {
      map.addSource('demand-points', {
        type: 'geojson',
        data: geojson,
      });

      map.addLayer({
        id: 'demand-heat',
        type: 'heatmap',
        source: 'demand-points',
        paint: {
          'heatmap-weight': ['get', 'weight'],
          'heatmap-intensity': 1.4,
          'heatmap-radius': 46,
          'heatmap-opacity': 0.82,
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0,
            'rgba(13, 148, 136, 0)',
            0.25,
            '#14B8A6',
            0.55,
            '#F59E0B',
            0.85,
            '#F97316',
            1,
            '#EF4444',
          ],
        },
      });

      map.addLayer({
        id: 'demand-centers',
        type: 'circle',
        source: 'demand-points',
        paint: {
          'circle-radius': 5,
          'circle-color': '#0B1E3D',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource('demand-points') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(geojson);
    }
  }, [geojson]);

  return (
    <div
      ref={containerRef}
      className="h-[460px] w-full overflow-hidden rounded-xl border border-slate-200 shadow-sm"
    />
  );
};
