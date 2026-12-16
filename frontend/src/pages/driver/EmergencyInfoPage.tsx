import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, FileWarning, Info, MapPin, ShieldAlert } from 'lucide-react';
import { apiFetchEmergencyResources } from '@/services/api';

interface ResourceItem {
  id: number | string;
  title: string;
  status: string;
  instructions: string;
  contact_placeholder: string;
}

const FALLBACK_RESOURCES: ResourceItem[] = [
  {
    id: 'ph-1',
    title: 'Municipal Traffic & Parking Control Desk',
    status: 'SIMULATED_PLACEHOLDER',
    contact_placeholder: 'UNCONFIGURED_PLACEHOLDER',
    instructions:
      'Official municipal helpline numbers must be populated by an authorized Nagpur administrator before live deployment.',
  },
  {
    id: 'ph-2',
    title: 'Authorized Towing & Impound Desk',
    status: 'SIMULATED_PLACEHOLDER',
    contact_placeholder: 'UNCONFIGURED_PLACEHOLDER',
    instructions:
      'Verify official RTO / Traffic Police channels prior to publishing vehicle recovery numbers.',
  },
];

export const EmergencyInfoPage: React.FC = () => {
  const navigate = useNavigate();
  const [resources, setResources] = useState<ResourceItem[]>(FALLBACK_RESOURCES);

  useEffect(() => {
    apiFetchEmergencyResources()
      .then((rows) => {
        if (rows.length > 0) setResources(rows);
      })
      .catch(() => {
        // Keep fallback placeholders if backend is offline
      });
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-navy-900">
            Emergency & Incident Information
          </h1>
          <p className="text-xs text-slate-500">
            Municipal dispatch placeholder status and in-app hazard reporting
          </p>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <div>
          <p className="font-bold">Demo Mode — Unconfigured Contacts</p>
          <p className="mt-0.5 leading-relaxed">
            PARKMIND does not fabricate emergency phone numbers. Contact entries below
            are unconfigured placeholders. In a real emergency, contact verified local
            public emergency services directly.
          </p>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {resources.map((item) => (
          <div
            key={item.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div>
              <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                <Info className="h-3 w-3" />
                {item.status}
              </span>
              <h2 className="mt-2.5 text-xs font-bold text-navy-900">{item.title}</h2>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                {item.instructions}
              </p>
            </div>
            <button
              type="button"
              disabled
              title="Unavailable — unconfigured placeholder"
              className="mt-4 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 py-1.5 font-mono text-[11px] font-semibold text-slate-400"
            >
              {item.contact_placeholder}
            </button>
          </div>
        ))}
      </div>

      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <div className="flex items-start gap-2.5">
          <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
          <div>
            <h3 className="text-xs font-bold text-navy-900">
              Report Blocked Access or Hazard (Demo)
            </h3>
            <p className="text-[11px] text-slate-600">
              Submit an obstruction report on a zone page to alert Admin reviewers.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/driver/home')}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
        >
          <MapPin className="h-3.5 w-3.5 text-teal-400" />
          Find Zone on Map
        </button>
      </div>
    </div>
  );
};
