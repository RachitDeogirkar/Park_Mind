import React, { useState } from 'react';
import { RotateCcw, Save, Settings } from 'lucide-react';
import { useParkMind } from '@/services/ParkMindContext';
import { DemoDataBanner } from '@/components/common/DemoDataBanner';

export const AdminSettingsPage: React.FC = () => {
  const { adminSettings, updateAdminSettings, resetAllDemoData } = useParkMind();

  const [horizon, setHorizon] = useState<15 | 30 | 60>(
    adminSettings.defaultForecastHorizonMin,
  );
  const [staleMinutes, setStaleMinutes] = useState(adminSettings.staleThresholdMinutes);
  const [highOccPct, setHighOccPct] = useState(adminSettings.autoFlagHighOccupancyPct);
  const [dualApproval, setDualApproval] = useState(
    adminSettings.requireDualApprovalForZones,
  );

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateAdminSettings({
      defaultForecastHorizonMin: horizon,
      staleThresholdMinutes: staleMinutes,
      autoFlagHighOccupancyPct: highOccPct,
      requireDualApprovalForZones: dualApproval,
    });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="text-lg font-bold text-navy-900">Admin Settings</h1>
        <p className="text-xs text-slate-500">
          Telemetry thresholds and Nagpur pilot simulation settings
        </p>
      </div>

      <DemoDataBanner />

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="flex items-center gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-navy-900 text-teal-400">
            <Settings className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-bold text-navy-900">System Parameters</p>
            <p className="text-[11px] text-slate-500">
              Stored locally in browser state for Phase 1
            </p>
          </div>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Default ML Forecast Horizon
            </label>
            <select
              value={horizon}
              onChange={(e) => setHorizon(Number(e.target.value) as 15 | 30 | 60)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
            >
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
              <option value={60}>60 minutes</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Stale Marker Threshold (mins)
            </label>
            <input
              type="number"
              min={5}
              max={180}
              value={staleMinutes}
              onChange={(e) => setStaleMinutes(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              High Congestion Threshold (%)
            </label>
            <input
              type="number"
              min={50}
              max={99}
              value={highOccPct}
              onChange={(e) => setHighOccPct(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
          </div>
        </div>

        <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3.5">
          <div>
            <p className="text-xs font-semibold text-navy-900">
              Require Legal Permit Verification Before Listing
            </p>
            <p className="text-[11px] text-slate-500">
              Ensures unverified zones remain flagged in pending review
            </p>
          </div>
          <input
            type="checkbox"
            checked={dualApproval}
            onChange={(e) => setDualApproval(e.target.checked)}
            className="h-4 w-4 accent-teal-600"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={resetAllDemoData}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Demo Data
          </button>

          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
          >
            <Save className="h-3.5 w-3.5 text-teal-400" />
            Save Settings
          </button>
        </div>
      </form>
    </div>
  );
};
