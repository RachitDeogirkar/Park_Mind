import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Bookmark, MapPin, Trash2 } from 'lucide-react';
import { useParkMind } from '@/services/ParkMindContext';
import { StatusBadge } from '@/components/common/StatusBadge';

export const SavedLocationsPage: React.FC = () => {
  const { savedLocations, zones, removeSavedLocation } = useParkMind();
  const navigate = useNavigate();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-navy-900">Saved Locations</h1>
          <p className="text-xs text-slate-500">
            Bookmarked Nagpur pilot parking zones for quick navigation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/driver/map')}
          className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
        >
          <MapPin className="h-3.5 w-3.5 text-teal-400" />
          Browse Map
        </button>
      </div>

      {savedLocations.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Bookmark className="mx-auto h-7 w-7 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-navy-900">No saved zones</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Save any zone from the map or zone details screen to keep it here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {savedLocations.map((item) => {
            const linkedZone = zones.find((z) => z.id === item.zoneId);
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-navy-900">{item.label}</p>
                    {linkedZone && <StatusBadge status={linkedZone.status} compact />}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {item.areaName} · {item.notes}
                  </p>
                  {linkedZone && (
                    <p className="mt-1 text-xs font-semibold text-teal-700 tabular-nums">
                      {linkedZone.availableSlots}/{linkedZone.totalCapacity} bays open
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => removeSavedLocation(item.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        item.zoneId ? `/driver/zones/${item.zoneId}` : '/driver/map',
                      )
                    }
                    className="rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
                  >
                    Open
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
