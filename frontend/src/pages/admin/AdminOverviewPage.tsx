import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  MapPin,
  MessageSquareWarning,
  ParkingSquare,
  XCircle,
} from 'lucide-react';
import { useParkMind } from '@/services/ParkMindContext';
import { apiAdminFetchOverview, type ApiAdminOverviewDto } from '@/services/api';
import { DEMO_HOURLY_DEMAND, PILOT_AREAS } from '@/services/demoData';
import { DemoDataBanner } from '@/components/common/DemoDataBanner';

export const AdminOverviewPage: React.FC = () => {
  const { zones, reports, sessions, reviewUserReport, apiConnected } = useParkMind();
  const navigate = useNavigate();
  const [serverOverview, setServerOverview] = useState<ApiAdminOverviewDto | null>(null);

  useEffect(() => {
    if (!apiConnected) return;
    apiAdminFetchOverview()
      .then(setServerOverview)
      .catch(() => {});
  }, [apiConnected, zones, reports, sessions]);

  const totalZones = serverOverview?.total_zones ?? zones.length;
  const totalCapacity =
    serverOverview?.total_capacity ?? zones.reduce((acc, z) => acc + z.totalCapacity, 0);
  const availableSpaces =
    serverOverview?.total_free_spaces ?? zones.reduce((acc, z) => acc + z.availableSlots, 0);
  const occupiedSpaces =
    serverOverview?.total_occupied_spaces ?? Math.max(0, totalCapacity - availableSpaces);
  const unknownZones =
    serverOverview?.unknown_status_zones ??
    zones.filter((z) => z.status === 'unknown').length;
  const activeSessions =
    serverOverview?.active_sessions ??
    sessions.filter((s) => s.status === 'active' || s.status === 'grace_period').length;

  const pendingReports = reports.filter((r) => r.status === 'pending');

  const highDemandLocalities =
    serverOverview?.high_demand_localities ??
    PILOT_AREAS.map((area) => {
      const areaZones = zones.filter((z) => z.areaId === area.id);
      const cap = areaZones.reduce((a, z) => a + z.totalCapacity, 0);
      const free = areaZones.reduce((a, z) => a + z.availableSlots, 0);
      const occ = Math.max(0, cap - free);
      return {
        locality: area.name,
        zone_count: areaZones.length,
        total_capacity: cap,
        free_spaces: free,
        occupied_spaces: occ,
        occupancy_pct: cap > 0 ? Math.round((occ / cap) * 100) : 0,
      };
    }).sort((a, b) => b.occupancy_pct - a.occupancy_pct);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-navy-900">Municipal Operations Overview</h1>
          <p className="text-xs text-slate-500">
            Live Nagpur pilot inventory, status counts, recent reports, and high-demand localities
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/admin/map')}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
          >
            Admin Map
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/zones')}
            className="rounded-lg bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
          >
            Manage Zones
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/analytics')}
            className="rounded-lg bg-teal-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
          >
            Analytics & Exports
          </button>
        </div>
      </div>

      <DemoDataBanner />

      {/* Required Admin Overview Metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {[
          { label: 'Registered Zones', value: totalZones, icon: MapPin },
          { label: 'Est. Capacity', value: totalCapacity, icon: ParkingSquare },
          { label: 'Available Spaces', value: availableSpaces, icon: CheckCircle2 },
          { label: 'Occupied Spaces', value: occupiedSpaces, icon: XCircle },
          { label: 'Unknown Zones', value: unknownZones, icon: HelpCircle },
          { label: 'Active Sessions', value: activeSessions, icon: Activity },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm"
            >
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {kpi.label}
                </p>
                <p className="mt-1 text-xl font-bold text-navy-900 tabular-nums">
                  {kpi.value}
                </p>
              </div>
              <Icon className="h-4 w-4 text-teal-700" />
            </div>
          );
        })}
      </div>

      {/* Main Chart + Recent Reports */}
      <div className="grid gap-4 xl:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-navy-900">
                Hourly Occupancy Timeline (%)
              </h2>
              <p className="text-[11px] text-slate-500">
                Sitabuldi vs Pilot Average (Simulated)
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/admin/analytics')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
            >
              Full Analytics <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={DEMO_HOURLY_DEMAND}>
                <defs>
                  <linearGradient id="tealGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0D9488" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#0D9488" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="hour" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} unit="%" />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="sitabuldi"
                  name="Sitabuldi (Demo)"
                  stroke="#0B1E3D"
                  strokeWidth={2}
                  fill="none"
                />
                <Area
                  type="monotone"
                  dataKey="predictedAvg"
                  name="Pilot Avg (Demo)"
                  stroke="#0D9488"
                  strokeWidth={2}
                  fill="url(#tealGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Recent User Reports */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-navy-900">
                <MessageSquareWarning className="h-4 w-4 text-orange-500" />
                Recent User Reports ({pendingReports.length} pending)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('/admin/reports')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
            >
              Moderate All <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {reports.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
              No reports logged yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {reports.slice(0, 4).map((rep) => (
                <div key={rep.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-navy-900">{rep.zoneName}</p>
                      <p className="text-[11px] text-slate-500">
                        {rep.areaName} · {rep.reportType.replace('_', ' ')} · {rep.createdAt}
                      </p>
                    </div>
                    <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                      {rep.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{rep.notes}</p>
                  {rep.status === 'pending' && (
                    <div className="mt-2 flex gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          reviewUserReport(rep.id, 'verified', 'Approved from Admin Overview')
                        }
                        className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          reviewUserReport(rep.id, 'rejected', 'Rejected from Admin Overview')
                        }
                        className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* High-Demand Localities */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
          High-Demand Localities (Sorted by Occupancy %)
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {highDemandLocalities.map((loc) => (
            <div
              key={loc.locality}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-3"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-navy-900">{loc.locality}</p>
                <span className="font-mono text-xs font-bold text-teal-700 tabular-nums">
                  {loc.occupancy_pct}%
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                {loc.occupied_spaces} occupied · {loc.free_spaces} free
              </p>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-slate-200">
                <div
                  className={`h-full ${
                    loc.occupancy_pct >= 80
                      ? 'bg-red-500'
                      : loc.occupancy_pct >= 50
                      ? 'bg-orange-500'
                      : 'bg-teal-600'
                  }`}
                  style={{ width: `${Math.min(100, loc.occupancy_pct)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
