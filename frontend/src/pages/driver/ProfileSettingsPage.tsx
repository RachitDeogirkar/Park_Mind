import React, { useState } from 'react';
import { RotateCcw, Save, User } from 'lucide-react';
import { useParkMind } from '@/services/ParkMindContext';
import { PILOT_AREAS } from '@/services/demoData';
import type { PilotAreaId } from '@/types/parking';

export const ProfileSettingsPage: React.FC = () => {
  const { profile, updateProfile, resetAllDemoData } = useParkMind();

  const [name, setName] = useState(profile.name);
  const [email, setEmail] = useState(profile.email);
  const [vehiclePlate, setVehiclePlate] = useState(profile.vehiclePlate);
  const [preferredVehicle, setPreferredVehicle] = useState<'2-Wheeler' | '4-Wheeler'>(
    profile.preferredVehicle,
  );
  const [preferredArea, setPreferredArea] = useState<PilotAreaId>(profile.preferredArea);
  const [liveAlertsEnabled, setLiveAlertsEnabled] = useState(profile.liveAlertsEnabled);
  const [aiForecastsEnabled, setAiForecastsEnabled] = useState(profile.aiForecastsEnabled);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile({
      name,
      email,
      vehiclePlate,
      preferredVehicle,
      preferredArea,
      liveAlertsEnabled,
      aiForecastsEnabled,
    });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="text-lg font-bold text-navy-900">Profile & Preferences</h1>
        <p className="text-xs text-slate-500">
          Driver vehicle defaults and Nagpur pilot area settings.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-navy-900 text-teal-400">
            <User className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-navy-900">{name}</p>
            <p className="text-xs text-slate-500">{email} · Driver Demo Profile</p>
          </div>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Full Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Vehicle Registration (Demo)
            </label>
            <input
              type="text"
              value={vehiclePlate}
              onChange={(e) => setVehiclePlate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Vehicle Type
            </label>
            <select
              value={preferredVehicle}
              onChange={(e) =>
                setPreferredVehicle(e.target.value as '2-Wheeler' | '4-Wheeler')
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
            >
              <option value="4-Wheeler">4-Wheeler</option>
              <option value="2-Wheeler">2-Wheeler</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Default Pilot Area
            </label>
            <select
              value={preferredArea}
              onChange={(e) => setPreferredArea(e.target.value as PilotAreaId)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
            >
              {PILOT_AREAS.map((area) => (
                <option key={area.id} value={area.id}>
                  {area.name}, {area.city}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-2 border-t border-slate-100 pt-3">
          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-semibold text-navy-900">
                Real-Time Availability Alerts (Demo)
              </p>
              <p className="text-[11px] text-slate-500">
                Notify when saved zones change occupancy state
              </p>
            </div>
            <input
              type="checkbox"
              checked={liveAlertsEnabled}
              onChange={(e) => setLiveAlertsEnabled(e.target.checked)}
              className="h-4 w-4 accent-teal-600"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-semibold text-navy-900">
                Show 30-Minute Forecast Indicators
              </p>
              <p className="text-[11px] text-slate-500">
                Display projected arrival occupancy on zone cards
              </p>
            </div>
            <input
              type="checkbox"
              checked={aiForecastsEnabled}
              onChange={(e) => setAiForecastsEnabled(e.target.checked)}
              className="h-4 w-4 accent-teal-600"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={resetAllDemoData}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Demo Dataset
          </button>

          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
          >
            <Save className="h-3.5 w-3.5" />
            Save Preferences
          </button>
        </div>
      </form>
    </div>
  );
};
