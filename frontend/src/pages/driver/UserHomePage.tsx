import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Bookmark, Clock, Maximize2, ShieldAlert } from 'lucide-react';
import { useParkMind } from '@/services/ParkMindContext';
import { ParkMindMap } from '@/maps/ParkMindMap';

export const UserHomePage: React.FC = () => {
  const { zones, sessions, savedLocations, endDemoSession } = useParkMind();
  const navigate = useNavigate();

  const availableCount = zones.filter((z) => z.status === 'available').length;
  const totalOpenSlots = zones.reduce((acc, z) => acc + z.availableSlots, 0);
  const activeSession = sessions.find((s) => s.status === 'active');

  return (
    <div className="flex flex-col">
      {/* Compact Operational Strip */}
      <div className="border-b border-slate-200 bg-white px-3 py-2 sm:px-5">
        <div className="mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-navy-900 tabular-nums">
              {availableCount} Open Zones · {totalOpenSlots} Bays Free (Demo)
            </span>

            {activeSession && (
              <div className="inline-flex items-center gap-2 rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-900">
                <span className="h-2 w-2 animate-pulse rounded-full bg-teal-600" />
                <span className="max-w-[180px] truncate">{activeSession.zoneName}</span>
                <button
                  type="button"
                  onClick={() => endDemoSession(activeSession.id)}
                  className="rounded bg-navy-900 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-navy-800"
                >
                  End
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => navigate('/driver/sessions')}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Clock className="h-3 w-3 text-teal-700" />
              Sessions
            </button>
            <button
              type="button"
              onClick={() => navigate('/driver/saved')}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Bookmark className="h-3 w-3 text-teal-700" />
              Saved ({savedLocations.length})
            </button>
            <button
              type="button"
              onClick={() => navigate('/driver/emergency')}
              className="hidden items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 sm:inline-flex"
            >
              <ShieldAlert className="h-3 w-3" />
              Emergency
            </button>
            <button
              type="button"
              onClick={() => navigate('/driver/map')}
              className="inline-flex items-center gap-1 rounded-md bg-navy-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-navy-800"
            >
              <Maximize2 className="h-3 w-3 text-teal-400" />
              Full Map
            </button>
          </div>
        </div>
      </div>

      {/* Map as Primary Interface */}
      <ParkMindMap heightClass="h-[calc(100vh-9.5rem)] lg:h-[calc(100vh-6rem)]" />
    </div>
  );
};
