import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  History,
  MessageSquareWarning,
  XCircle,
} from 'lucide-react';
import { useParkMind } from '@/services/ParkMindContext';
import { apiAdminAuditLogs, type ApiAuditLogDto } from '@/services/api';
import { DemoDataBanner } from '@/components/common/DemoDataBanner';

export const UserReportsPage: React.FC = () => {
  const { reports, reviewUserReport, apiConnected } = useParkMind();
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'pending' | 'conflicting' | 'verified' | 'rejected'
  >('all');
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [auditLogs, setAuditLogs] = useState<ApiAuditLogDto[]>([]);

  const loadAuditLogs = () => {
    if (!apiConnected) return;
    apiAdminAuditLogs()
      .then(setAuditLogs)
      .catch(() => {});
  };

  useEffect(() => {
    loadAuditLogs();
  }, [apiConnected, reports]);

  const visible = reports.filter((r) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'conflicting') return Boolean(r.hasConflict);
    return r.status === statusFilter;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-navy-900">Report Moderation & Audit History</h1>
          <p className="text-xs text-slate-500">
            Review submitted & conflicting reports, record moderation reasons, and inspect audit logs
          </p>
        </div>

        <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
          {(['all', 'pending', 'conflicting', 'verified', 'rejected'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-md px-3 py-1 text-xs font-semibold capitalize transition ${
                statusFilter === tab
                  ? 'bg-navy-900 text-white'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      <DemoDataBanner />

      {visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <MessageSquareWarning className="mx-auto h-7 w-7 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-navy-900">
            No reports match this filter
          </p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {visible.map((rep) => (
            <div
              key={rep.id}
              className={`flex flex-col justify-between rounded-xl border bg-white p-4 shadow-sm ${
                rep.hasConflict ? 'border-amber-300' : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold uppercase text-navy-800">
                        {rep.reportType.replace('_', ' ')}
                      </span>
                      {rep.hasConflict && (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-900">
                          <AlertTriangle className="h-3 w-3" />
                          Conflicting Reports
                        </span>
                      )}
                    </div>
                    <h2 className="mt-2 text-sm font-bold text-navy-900">
                      {rep.zoneName}
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      {rep.areaName} · {rep.reporterName} · {rep.createdAt}
                    </p>
                  </div>
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${
                      rep.status === 'verified'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : rep.status === 'rejected'
                        ? 'border-rose-200 bg-rose-50 text-rose-700'
                        : 'border-orange-200 bg-orange-50 text-orange-700'
                    }`}
                  >
                    {rep.status}
                  </span>
                </div>

                <p className="mt-2.5 rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs text-slate-700">
                  {rep.notes}
                </p>
                {rep.reportedSlots !== undefined && (
                  <p className="mt-2 text-xs font-semibold text-teal-700 tabular-nums">
                    Reported Open Bays: {rep.reportedSlots}
                  </p>
                )}
                {rep.moderationReason && (
                  <p className="mt-1.5 text-[11px] text-slate-600">
                    <strong>Recorded Reason:</strong> {rep.moderationReason}
                  </p>
                )}
              </div>

              <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                <input
                  type="text"
                  value={reasons[rep.id] ?? ''}
                  onChange={(e) =>
                    setReasons((prev) => ({ ...prev, [rep.id]: e.target.value }))
                  }
                  placeholder="Enter moderation reason (stored in audit log)..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs outline-none focus:border-teal-600 focus:bg-white"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={rep.status === 'rejected'}
                    onClick={() =>
                      reviewUserReport(
                        rep.id,
                        'rejected',
                        reasons[rep.id]?.trim() || 'Rejected by municipal reviewer',
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45"
                  >
                    <XCircle className="h-3.5 w-3.5 text-rose-600" />
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={rep.status === 'verified'}
                    onClick={() =>
                      reviewUserReport(
                        rep.id,
                        'verified',
                        reasons[rep.id]?.trim() || 'Verified & synced by municipal reviewer',
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-45"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve & Sync
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Audit History */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center gap-2">
          <History className="h-4 w-4 text-teal-700" />
          <h2 className="text-sm font-bold text-navy-900">
            Admin Audit History ({auditLogs.length})
          </h2>
        </div>

        {auditLogs.length === 0 ? (
          <p className="text-xs text-slate-500">
            No audit events loaded (sign in to the FastAPI Admin Console to view persistent audit logs).
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Timestamp</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Target</th>
                  <th className="px-3 py-2">Details / Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.slice(0, 15).map((log) => (
                  <tr key={log.id}>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2 font-semibold text-navy-900">{log.action}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                      {log.target_table}
                      {log.target_id ? ` #${log.target_id}` : ''}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-slate-600">
                      {log.details_json ? JSON.stringify(log.details_json) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
