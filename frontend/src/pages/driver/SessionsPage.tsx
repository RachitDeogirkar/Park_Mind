import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Car,
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  MapPin,
  Play,
  PlusCircle,
  Square,
} from 'lucide-react';
import { useParkMind } from '@/services/ParkMindContext';
import { DemoDataBanner } from '@/components/common/DemoDataBanner';

export const SessionsPage: React.FC = () => {
  const {
    zones,
    sessions,
    startDemoSession,
    extendDemoSession,
    markLeavingSession,
    endDemoSession,
  } = useParkMind();
  const navigate = useNavigate();

  const selectableZones = zones.filter((z) => z.status !== 'restricted');
  const [selectedZoneId, setSelectedZoneId] = useState<string>(
    selectableZones[0]?.id ?? zones[0]?.id ?? '',
  );
  const [vehicleType, setVehicleType] = useState<'2-Wheeler' | '4-Wheeler'>('4-Wheeler');
  const [durationPreset, setDurationPreset] = useState<number | 'custom'>(30);
  const [customMinutes, setCustomMinutes] = useState('15');
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  const active = sessions.filter(
    (s) => s.status === 'active' || s.status === 'grace_period' || s.status === 'leaving',
  );
  const past = sessions.filter(
    (s) => s.status === 'completed' || s.status === 'expired' || s.status === 'cancelled',
  );

  const effectiveDuration =
    durationPreset === 'custom'
      ? Math.max(5, Math.min(1440, Number(customMinutes) || 15))
      : durationPreset;

  const handleQuickPark = async (e: React.FormEvent) => {
    e.preventDefault();
    const zone = zones.find((z) => z.id === selectedZoneId);
    if (!zone) return;
    setLoadingId('park_here');
    setFeedback(null);
    try {
      await startDemoSession(zone, vehicleType, effectiveDuration);
      setFeedback({
        kind: 'success',
        message: `Checked in at ${zone.name} for ${effectiveDuration} mins (30-min grace period follows).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Unable to start session',
      });
    } finally {
      setLoadingId(null);
    }
  };

  const handleSessionAction = async (
    key: string,
    fn: () => Promise<void>,
    successMsg: string,
  ) => {
    setLoadingId(key);
    setFeedback(null);
    try {
      await fn();
      setFeedback({ kind: 'success', message: successMsg });
    } catch (err) {
      setFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Action failed',
      });
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-navy-900">My Parking Sessions</h1>
          <p className="text-xs text-slate-500">
            Start sessions with expected duration, handle 30-min grace periods, extend, or
            signal departure.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/driver/map')}
          className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
        >
          <MapPin className="h-3.5 w-3.5 text-teal-400" />
          Open Map
        </button>
      </div>

      <DemoDataBanner text="30-minute grace period starts at expected end time. Expired sessions mark zone UNKNOWN unless vacancy is independently confirmed." />

      {feedback && (
        <div
          className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            feedback.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {feedback.kind === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Quick "I parked here" Form */}
      <form
        onSubmit={handleQuickPark}
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Quick Check-In — I Parked Here
        </h2>
        <div className="mt-3 grid gap-3 md:grid-cols-12">
          <div className="md:col-span-5">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Parking Zone
            </label>
            <select
              value={selectedZoneId}
              onChange={(e) => setSelectedZoneId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-navy-900"
            >
              {zones.map((z) => (
                <option key={z.id} value={z.id} disabled={z.status === 'restricted'}>
                  {z.name} ({z.areaName}) — {z.status.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Vehicle Type
            </label>
            <select
              value={vehicleType}
              onChange={(e) =>
                setVehicleType(e.target.value as '2-Wheeler' | '4-Wheeler')
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-navy-900"
            >
              <option value="4-Wheeler">4-Wheeler</option>
              <option value="2-Wheeler">2-Wheeler</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Expected Duration
            </label>
            <div className="flex gap-1.5">
              <select
                value={durationPreset}
                onChange={(e) => {
                  const val = e.target.value;
                  setDurationPreset(val === 'custom' ? 'custom' : Number(val));
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-navy-900"
              >
                <option value={5}>5 minutes</option>
                <option value={10}>10 minutes</option>
                <option value={30}>30 minutes</option>
                <option value={60}>1 hour</option>
                <option value="custom">Custom...</option>
              </select>
              {durationPreset === 'custom' && (
                <input
                  type="number"
                  min={5}
                  max={1440}
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(e.target.value)}
                  className="w-20 rounded-lg border border-slate-300 px-2 py-2 text-xs tabular-nums"
                  placeholder="mins"
                />
              )}
            </div>
          </div>

          <div className="flex items-end md:col-span-2">
            <button
              type="submit"
              disabled={loadingId === 'park_here'}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {loadingId === 'park_here' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              I parked here
            </button>
          </div>
        </div>
      </form>

      {/* Active & Grace Period Sessions */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Active & Grace-Period ({active.length})
        </h2>

        {active.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <Clock className="mx-auto h-7 w-7 text-slate-400" />
            <p className="mt-2 text-sm font-semibold text-navy-900">
              No active parking session
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Use "I parked here" above or open any available zone to start a session.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {active.map((sess) => (
              <div
                key={sess.id}
                className={`rounded-xl border bg-white p-4 shadow-sm ${
                  sess.status === 'grace_period'
                    ? 'border-orange-300'
                    : sess.status === 'leaving'
                    ? 'border-amber-300'
                    : 'border-teal-300'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${
                        sess.status === 'grace_period'
                          ? 'border-orange-200 bg-orange-50 text-orange-800'
                          : sess.status === 'leaving'
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-teal-200 bg-teal-50 text-teal-800'
                      }`}
                    >
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
                      {sess.status === 'grace_period'
                        ? '30m Grace Period'
                        : sess.status === 'leaving'
                        ? 'Leaving Soon'
                        : 'Active Session'}
                    </span>
                    <h3 className="mt-2 text-sm font-bold text-navy-900">
                      {sess.zoneName}
                    </h3>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {sess.areaName} · {sess.expectedDurationMinutes}m planned · End:{' '}
                      {new Date(sess.expectedEndAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      (Grace:{' '}
                      {new Date(sess.graceEndsAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      )
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-right tabular-nums">
                    <p className="text-[10px] font-semibold uppercase text-slate-400">
                      Est. Fee
                    </p>
                    <p className="text-sm font-bold text-navy-900">
                      ₹{sess.estimatedCostInr}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-slate-600">
                    <Car className="h-3.5 w-3.5 text-teal-700" />
                    {sess.vehicleNumber} ({sess.vehicleType})
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {sess.status !== 'leaving' && (
                      <button
                        type="button"
                        disabled={loadingId !== null}
                        onClick={() =>
                          handleSessionAction(
                            `leave-${sess.id}`,
                            () => markLeavingSession(sess.id),
                            'Marked Vacating Soon for nearby drivers.',
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-900 hover:bg-orange-100"
                      >
                        <LogOut className="h-3 w-3" />
                        I'm leaving
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={loadingId !== null}
                      onClick={() =>
                        handleSessionAction(
                          `ext-${sess.id}`,
                          () => extendDemoSession(sess.id, 30),
                          'Extended parking time by +30 minutes.',
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-navy-900 hover:bg-slate-50"
                    >
                      <PlusCircle className="h-3 w-3 text-teal-700" />
                      +30m
                    </button>
                    <button
                      type="button"
                      disabled={loadingId !== null}
                      onClick={() =>
                        handleSessionAction(
                          `end-${sess.id}`,
                          () => endDemoSession(sess.id),
                          'Session completed and recorded.',
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-3 py-1 text-xs font-semibold text-white hover:bg-navy-800"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      End
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* History */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          History & Expired ({past.length})
        </h2>
        <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {past.map((sess) => (
            <div
              key={sess.id}
              className="flex flex-col justify-between gap-2 px-4 py-3 sm:flex-row sm:items-center"
            >
              <div className="flex items-center gap-3">
                {sess.status === 'expired' ? (
                  <AlertCircle className="h-4 w-4 shrink-0 text-slate-500" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                )}
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-bold text-navy-900">{sess.zoneName}</p>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                      {sess.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {sess.areaName} · {sess.durationMinutes} mins
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs font-semibold text-navy-900 tabular-nums">
                  ₹{sess.estimatedCostInr}
                </span>
                <button
                  type="button"
                  onClick={() => navigate(`/driver/zones/${sess.zoneId}`)}
                  className="text-xs font-semibold text-teal-700 hover:underline"
                >
                  Details
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
