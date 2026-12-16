import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Clock,
  Compass,
  Download,
  FileText,
  ShieldAlert,
} from 'lucide-react';
import { useParkMind } from '@/services/ParkMindContext';
import {
  apiAdminFetchOccupancyAnalytics,
  type ApiAdminOccupancyAnalyticsDto,
} from '@/services/api';
import { DEMO_HOURLY_DEMAND, PILOT_AREAS } from '@/services/demoData';
import { DemandHeatmapMap } from '@/maps/DemandHeatmapMap';
import { DemoDataBanner } from '@/components/common/DemoDataBanner';
import { downloadAnalyticsPdf } from '@/utils/pdfExport';

export const OccupancyAnalyticsPage: React.FC = () => {
  const { zones, reports, sessions, apiConnected, pushToast } = useParkMind();
  const [selectedMetric, setSelectedMetric] = useState<'all' | 'peak'>('all');
  const [analytics, setAnalytics] = useState<ApiAdminOccupancyAnalyticsDto | null>(null);

  useEffect(() => {
    if (!apiConnected) return;
    apiAdminFetchOccupancyAnalytics()
      .then(setAnalytics)
      .catch(() => {});
  }, [apiConnected, zones, reports, sessions]);

  const localityBreakdown = useMemo(() => {
    if (analytics?.locality_breakdown) {
      return analytics.locality_breakdown.map((l) => ({
        area: l.locality,
        occupied: l.occupied_spaces,
        available: l.free_spaces,
        occupancyPct: l.occupancy_pct,
      }));
    }
    return PILOT_AREAS.map((area) => {
      const areaZones = zones.filter((z) => z.areaId === area.id);
      const total = areaZones.reduce((a, z) => a + z.totalCapacity, 0);
      const open = areaZones.reduce((a, z) => a + z.availableSlots, 0);
      const occ = Math.max(0, total - open);
      return {
        area: area.name,
        occupied: occ,
        available: open,
        occupancyPct: total > 0 ? Math.round((occ / total) * 100) : 0,
      };
    });
  }, [analytics, zones]);

  const zoneUtilization = useMemo(() => {
    if (analytics?.zone_utilization) return analytics.zone_utilization;
    return zones.map((z) => {
      const occ = Math.max(0, z.totalCapacity - z.availableSlots);
      const util = z.totalCapacity > 0 ? Math.round((occ / z.totalCapacity) * 100) : 0;
      const sessCount = sessions.filter((s) => s.zoneId === z.id).length;
      return {
        zone_id: Number(z.id) || 0,
        zone_code: z.code,
        zone_name: z.name,
        locality: z.areaName,
        capacity: z.totalCapacity,
        free_spaces: z.availableSlots,
        occupied_spaces: occ,
        utilization_pct: util,
        session_count: sessCount,
        turnover_rate: Number((sessCount / Math.max(1, z.totalCapacity)).toFixed(2)),
        freshness_bucket: 'Fresh (<15m)',
        parking_status: z.status,
      };
    });
  }, [analytics, zones, sessions]);

  const reportVolume = useMemo(() => {
    if (analytics?.report_volume) return analytics.report_volume;
    const map: Record<string, { total: number; pending: number; verified: number; rejected: number }> = {};
    reports.forEach((r) => {
      const row = map[r.reportType] ?? { total: 0, pending: 0, verified: 0, rejected: 0 };
      row.total += 1;
      row[r.status] += 1;
      map[r.reportType] = row;
    });
    return Object.entries(map).map(([report_type, c]) => ({ report_type, ...c }));
  }, [analytics, reports]);

  const freshness = analytics?.freshness_summary ?? {
    fresh_lt_15m: zones.filter((z) => z.status !== 'unknown').length,
    aging_15_60m: 0,
    stale_gt_60m: zones.filter((z) => z.status === 'unknown').length,
  };

  const recommendations = useMemo(() => {
    if (analytics?.decision_support) return analytics.decision_support;
    return zones
      .filter((z) => z.status === 'unknown' || z.status === 'restricted')
      .map((z) => ({
        category: z.status === 'unknown' ? 'field_inspection' : 'signage_review',
        priority: z.status === 'unknown' ? 'high' : 'medium',
        zone_id: Number(z.id) || null,
        zone_name: z.name,
        locality: z.areaName,
        reason:
          z.status === 'unknown'
            ? 'Zone status is UNKNOWN — recommended for field inspection.'
            : 'Restricted zone — review physical signage on site.',
        advisory_note:
          'Recommendation for human review only — not an automatic enforcement action.',
      }));
  }, [analytics, zones]);

  const handleExportCsv = () => {
    const header =
      'Code,Name,Locality,Status,Capacity,FreeSpaces,UtilizationPct,Sessions,TurnoverRate,Freshness\n';
    const rows = zoneUtilization
      .map(
        (z) =>
          `${z.zone_code},"${z.zone_name}",${z.locality},${z.parking_status},${z.capacity},${z.free_spaces},${z.utilization_pct},${z.session_count},${z.turnover_rate},"${z.freshness_bucket}"`,
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'parkmind_nagpur_analytics.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    pushToast('CSV exported', 'Downloaded parking analytics & turnover CSV', 'success');
  };

  const handleExportPdf = () => {
    const lines: string[] = [
      'NOTE: Simulated Nagpur Pilot Dataset — Advisory Decision Support Only',
      `Data Freshness: Fresh(<15m)=${freshness.fresh_lt_15m}, Aging(15-60m)=${freshness.aging_15_60m}, Stale(>60m)=${freshness.stale_gt_60m}`,
      '',
      '--- LOCALITY DEMAND ---',
      ...localityBreakdown.map(
        (l) =>
          `${l.area}: Occupied=${l.occupied}, Free=${l.available}, Occupancy=${l.occupancyPct}%`,
      ),
      '',
      '--- ZONE UTILIZATION & TURNOVER ---',
      ...zoneUtilization.slice(0, 10).map(
        (z) =>
          `${z.zone_code} (${z.locality}): ${z.utilization_pct}% util | ${z.free_spaces}/${z.capacity} free | turnover=${z.turnover_rate} | ${z.freshness_bucket}`,
      ),
      '',
      '--- DECISION SUPPORT RECOMMENDATIONS (HUMAN REVIEW ONLY) ---',
      ...(recommendations.length === 0
        ? ['No immediate field/signage/traffic recommendations flagged.']
        : recommendations.slice(0, 10).map(
            (r) =>
              `[${r.priority.toUpperCase()} - ${r.category}] ${r.locality} (${r.zone_name ?? 'Area'}): ${r.reason}`,
          )),
    ];
    downloadAnalyticsPdf(
      'PARKMIND Municipal Analytics & Decision Support Report',
      lines,
      'parkmind_nagpur_analytics.pdf',
    );
    pushToast('PDF exported', 'Downloaded parkmind_nagpur_analytics.pdf', 'success');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-navy-900">
            Occupancy Analytics & Decision Support
          </h1>
          <p className="text-xs text-slate-500">
            Timeline, heatmap, locality demand, utilization, turnover, report volume, freshness, and advisory indicators
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
            {(['all', 'peak'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSelectedMetric(m)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                  selectedMetric === m
                    ? 'bg-navy-900 text-white'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                {m === 'all' ? 'Full Day' : 'Peak Hours'}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5 text-teal-700" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
          >
            <FileText className="h-3.5 w-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      <DemoDataBanner />

      {/* Data Freshness Strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-[10px] font-bold uppercase text-slate-400">
            Data Freshness · Fresh (&lt;15m)
          </p>
          <p className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
            {freshness.fresh_lt_15m} zones
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-[10px] font-bold uppercase text-slate-400">
            Data Freshness · Aging (15–60m)
          </p>
          <p className="mt-1 text-xl font-bold text-orange-600 tabular-nums">
            {freshness.aging_15_60m} zones
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-[10px] font-bold uppercase text-slate-400">
            Data Freshness · Stale (&gt;60m)
          </p>
          <p className="mt-1 text-xl font-bold text-slate-600 tabular-nums">
            {freshness.stale_gt_60m} zones
          </p>
        </div>
      </div>

      {/* Charts: Locality Demand + Occupancy Timeline */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-bold text-navy-900">Locality-Wise Parking Demand</h2>
          <p className="mb-3 text-[11px] text-slate-500">
            Occupied vs Available spaces across Nagpur corridors
          </p>
          <div className="h-68 w-full">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={localityBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="area" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="occupied" name="Occupied (Demo)" stackId="a" fill="#0B1E3D" />
                <Bar
                  dataKey="available"
                  name="Available (Demo)"
                  stackId="a"
                  fill="#0D9488"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-bold text-navy-900">Parking Occupancy Timeline (%)</h2>
          <p className="mb-3 text-[11px] text-slate-500">
            Simulated diurnal occupancy across corridors
          </p>
          <div className="h-68 w-full">
            <ResponsiveContainer width="100%" height={260}>
              <LineChart
                data={
                  selectedMetric === 'peak'
                    ? (analytics?.hourly_demand ?? DEMO_HOURLY_DEMAND).slice(2, 8)
                    : analytics?.hourly_demand ?? DEMO_HOURLY_DEMAND
                }
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="hour" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} unit="%" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="sitabuldi" name="Sitabuldi" stroke="#0B1E3D" strokeWidth={2} />
                <Line type="monotone" dataKey="civilLines" name="Civil Lines" stroke="#0D9488" strokeWidth={2} />
                <Line type="monotone" dataKey="mohanNagar" name="Mohan Nagar" stroke="#EA580C" strokeWidth={2} />
                <Line type="monotone" dataKey="jaripatka" name="Jaripatka" stroke="#4F46E5" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Report Volume + Demand Heatmap */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-5">
          <h2 className="text-sm font-bold text-navy-900">Report Volume by Type</h2>
          <p className="mb-3 text-[11px] text-slate-500">
            Breakdown of driver-submitted reports by moderation state
          </p>
          {reportVolume.length === 0 ? (
            <p className="text-xs text-slate-500">No reports recorded yet.</p>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={reportVolume}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="report_type" tick={{ fontSize: 10, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="pending" name="Pending" stackId="r" fill="#F97316" />
                  <Bar dataKey="verified" name="Verified" stackId="r" fill="#10B981" />
                  <Bar dataKey="rejected" name="Rejected" stackId="r" fill="#EF4444" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-7">
          <h2 className="mb-1 text-sm font-bold text-navy-900">Demand Heatmap Preview</h2>
          <p className="mb-3 text-[11px] text-slate-500">
            Live spatial intensity across Nagpur pilot corridors
          </p>
          <DemandHeatmapMap zones={zones} metricMode="current_occupancy" />
        </div>
      </div>

      {/* Zone Utilization & Parking Turnover Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-bold text-navy-900">
            Zone Utilization & Parking Turnover
          </h2>
        </div>
        <table className="w-full min-w-[780px] text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Zone</th>
              <th className="px-4 py-2.5">Locality</th>
              <th className="px-4 py-2.5">Utilization</th>
              <th className="px-4 py-2.5">Free / Cap</th>
              <th className="px-4 py-2.5">Sessions</th>
              <th className="px-4 py-2.5">Turnover Rate</th>
              <th className="px-4 py-2.5">Freshness</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {zoneUtilization.map((z) => (
              <tr key={z.zone_code}>
                <td className="px-4 py-2.5 font-semibold text-navy-900">{z.zone_name}</td>
                <td className="px-4 py-2.5 text-slate-600">{z.locality}</td>
                <td className="px-4 py-2.5 font-bold text-teal-700">{z.utilization_pct}%</td>
                <td className="px-4 py-2.5">
                  {z.free_spaces}/{z.capacity}
                </td>
                <td className="px-4 py-2.5">{z.session_count}</td>
                <td className="px-4 py-2.5 font-mono">{z.turnover_rate}x</td>
                <td className="px-4 py-2.5 text-slate-600">{z.freshness_bucket}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Decision Support Recommendations (Human Review Only) */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-navy-900">
              <Compass className="h-4 w-4 text-teal-700" />
              Municipal Decision Support Recommendations
            </h2>
            <p className="text-[11px] text-slate-500">
              Advisory indicators for field inspection, parking signage, and traffic-management attention — for human review only (never automatic enforcement).
            </p>
          </div>
        </div>

        {recommendations.length === 0 ? (
          <p className="text-xs text-slate-500">
            No immediate field inspection, signage, or congestion recommendations flagged.
          </p>
        ) : (
          <div className="grid gap-2.5 md:grid-cols-2">
            {recommendations.map((rec, idx) => (
              <div
                key={`${rec.category}-${rec.zone_id ?? idx}`}
                className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                {rec.category === 'field_inspection' ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
                ) : rec.category === 'signage_review' ? (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-purple-600" />
                ) : (
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-navy-900 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                      {rec.category.replace(/_/g, ' ')}
                    </span>
                    <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                      {rec.priority} priority
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-bold text-navy-900">
                    {rec.zone_name ?? rec.locality} ({rec.locality})
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">{rec.reason}</p>
                  <p className="mt-1 text-[10px] italic text-slate-500">
                    {rec.advisory_note}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
