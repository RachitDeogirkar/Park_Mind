import React, { useState } from 'react';
import { Flame, TrendingUp } from 'lucide-react';
import { useParkMind } from '@/services/ParkMindContext';
import { PILOT_AREAS } from '@/services/demoData';
import { DemandHeatmapMap } from '@/maps/DemandHeatmapMap';
import { DemoDataBanner } from '@/components/common/DemoDataBanner';

export const DemandHeatmapPage: React.FC = () => {
  const { zones } = useParkMind();
  const [metricMode, setMetricMode] = useState<'current_occupancy' | 'predicted_30m'>(
    'current_occupancy',
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-navy-900">Demand Heatmap</h1>
          <p className="text-xs text-slate-500">
            Geospatial congestion intensity across Nagpur pilot zones (Simulated)
          </p>
        </div>

        <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
          <button
            type="button"
            onClick={() => setMetricMode('current_occupancy')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              metricMode === 'current_occupancy'
                ? 'bg-navy-900 text-white'
                : 'text-slate-600 hover:text-navy-900'
            }`}
          >
            <Flame className="h-3.5 w-3.5 text-orange-400" />
            Current Occupancy
          </button>
          <button
            type="button"
            onClick={() => setMetricMode('predicted_30m')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              metricMode === 'predicted_30m'
                ? 'bg-teal-600 text-white'
                : 'text-slate-600 hover:text-navy-900'
            }`}
          >
            <TrendingUp className="h-3.5 w-3.5" />
            30m Forecast Load
          </button>
        </div>
      </div>

      <DemoDataBanner />

      <DemandHeatmapMap zones={zones} metricMode={metricMode} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {PILOT_AREAS.map((area) => {
          const areaZones = zones.filter((z) => z.areaId === area.id);
          const avgOcc =
            areaZones.length > 0
              ? Math.round(
                  areaZones.reduce((acc, z) => {
                    const current =
                      z.totalCapacity > 0
                        ? ((z.totalCapacity - z.availableSlots) / z.totalCapacity) * 100
                        : 50;
                    return (
                      acc +
                      (metricMode === 'current_occupancy'
                        ? current
                        : z.aiPredictedOccupancy30m)
                    );
                  }, 0) / areaZones.length,
                )
              : 0;

          return (
            <div
              key={area.id}
              className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm"
            >
              <p className="text-xs font-bold text-navy-900">{area.name}</p>
              <div className="mt-1.5 flex items-baseline justify-between">
                <span className="text-lg font-bold text-teal-700 tabular-nums">
                  {avgOcc}%
                </span>
                <span className="text-[11px] font-medium text-slate-500">
                  {avgOcc >= 75 ? 'High' : avgOcc >= 50 ? 'Moderate' : 'Low'}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-slate-100">
                <div
                  className={`h-full ${
                    avgOcc >= 75
                      ? 'bg-red-500'
                      : avgOcc >= 50
                      ? 'bg-orange-500'
                      : 'bg-teal-600'
                  }`}
                  style={{ width: `${Math.min(100, avgOcc)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
