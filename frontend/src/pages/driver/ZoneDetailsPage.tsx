import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Bookmark,
  BrainCircuit,
  CheckCircle2,
  Clock,
  Flag,
  Loader2,
  LogOut,
  MapPin,
  Play,
  PlusCircle,
  ShieldCheck,
} from 'lucide-react';
import { useParkMind } from '@/services/ParkMindContext';
import {
  apiRequestPrediction,
  type ApiPredictionDetailDto,
} from '@/services/api';
import { NAGPUR_CENTER } from '@/services/demoData';
import { haversineDistanceKm } from '@/utils/parkingStatus';
import { LegalBadge, StatusBadge } from '@/components/common/StatusBadge';
import { DemoDataBanner } from '@/components/common/DemoDataBanner';

type PendingConfirmAction =
  | null
  | { type: 'park_here'; title: string; summary: string }
  | { type: 'report_occupied'; title: string; summary: string }
  | { type: 'report_available'; title: string; summary: string }
  | { type: 'im_leaving'; title: string; summary: string }
  | { type: 'extend'; title: string; summary: string }
  | { type: 'report_incorrect'; title: string; summary: string };

const DURATION_PRESETS = [
  { label: '5 min', minutes: 5 },
  { label: '10 min', minutes: 10 },
  { label: '30 min', minutes: 30 },
  { label: '1 hour', minutes: 60 },
];

export const ZoneDetailsPage: React.FC = () => {
  const { zoneId } = useParams<{ zoneId: string }>();
  const navigate = useNavigate();
  const {
    zones,
    sessions,
    savedLocations,
    vacancyClaims,
    currentUserId,
    toggleSaveZone,
    startDemoSession,
    extendDemoSession,
    markLeavingSession,
    reportZoneLeaving,
    expressVacancyInterest,
    cancelVacancySignal,
    confirmVacancyDeparture,
    submitUserReport,
  } = useParkMind();

  const [selectedZoneId, setSelectedZoneId] = useState<string>(zoneId ?? zones[0]?.id ?? '');
  const zone =
    zones.find((z) => z.id === selectedZoneId) ??
    zones.find((z) => z.id === zoneId) ??
    zones[0];

  const [vehicleType, setVehicleType] = useState<'2-Wheeler' | '4-Wheeler'>('4-Wheeler');
  const [durationPreset, setDurationPreset] = useState<number | 'custom'>(60);
  const [customMinutes, setCustomMinutes] = useState<string>('45');
  const [extendMinutes, setExtendMinutes] = useState<number>(30);
  const [leavingWindowMinutes, setLeavingWindowMinutes] = useState<number>(10);
  const [reportedFreeSpaces, setReportedFreeSpaces] = useState<string>('4');
  const [notes, setNotes] = useState<string>('');

  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction>(null);
  const [loadingAction, setLoadingAction] = useState(false);
  const [forecastHorizon, setForecastHorizon] = useState<15 | 30 | 60>(30);
  const [livePrediction, setLivePrediction] = useState<ApiPredictionDetailDto | null>(null);
  const [loadingPrediction, setLoadingPrediction] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    const numericId = Number(zone?.id);
    if (!Number.isFinite(numericId) || numericId <= 0) return;
    let cancelled = false;
    setLoadingPrediction(true);
    apiRequestPrediction(numericId, forecastHorizon)
      .then((res) => {
        if (!cancelled) setLivePrediction(res);
      })
      .catch(() => {
        if (!cancelled) setLivePrediction(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingPrediction(false);
      });
    return () => {
      cancelled = true;
    };
  }, [zone?.id, forecastHorizon]);

  if (!zone) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm font-bold text-navy-900">Zone not found.</p>
        <button
          type="button"
          onClick={() => navigate('/driver/map')}
          className="mt-4 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white"
        >
          Back to Map
        </button>
      </div>
    );
  }

  const effectiveDuration =
    durationPreset === 'custom'
      ? Math.max(5, Math.min(1440, Number(customMinutes) || 30))
      : durationPreset;

  const activeSession = sessions.find(
    (s) =>
      s.zoneId === zone.id &&
      (s.status === 'active' || s.status === 'grace_period' || s.status === 'leaving'),
  );

  const isSaved = savedLocations.some((s) => s.zoneId === zone.id);
  const isRestricted = zone.status === 'restricted';
  const occupancyPct =
    zone.totalCapacity > 0
      ? Math.round(((zone.totalCapacity - zone.availableSlots) / zone.totalCapacity) * 100)
      : 0;

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    setLoadingAction(true);
    setFeedback(null);

    try {
      switch (pendingConfirm.type) {
        case 'park_here': {
          await startDemoSession(zone, vehicleType, effectiveDuration);
          setFeedback({
            kind: 'success',
            message: `Parked here at ${zone.name} for ${effectiveDuration} mins. A 30-minute grace period applies after expected end.`,
          });
          break;
        }
        case 'report_occupied': {
          await submitUserReport({
            zoneId: zone.id,
            reportType: 'occupied',
            reportedSlots: 0,
            notes: notes.trim() || 'Driver reported zone occupied',
          });
          setFeedback({
            kind: 'success',
            message: 'Occupied report recorded and status logic evaluated.',
          });
          setNotes('');
          break;
        }
        case 'report_available': {
          const spaces = Math.max(1, Number(reportedFreeSpaces) || 1);
          await submitUserReport({
            zoneId: zone.id,
            reportType: 'available',
            reportedSlots: spaces,
            notes: notes.trim() || `Driver reported ~${spaces} space(s) available`,
          });
          setFeedback({
            kind: 'success',
            message: `Available report submitted (${spaces} estimated free spaces).`,
          });
          setNotes('');
          break;
        }
        case 'im_leaving': {
          if (activeSession && activeSession.status !== 'leaving') {
            await markLeavingSession(activeSession.id);
          } else {
            await reportZoneLeaving(zone, vehicleType, leavingWindowMinutes);
          }
          setFeedback({
            kind: 'success',
            message: `Exit signal recorded (~${leavingWindowMinutes}m window). Zone marked Vacating Soon (not guaranteed).`,
          });
          break;
        }
        case 'extend': {
          if (!activeSession) {
            throw new Error('Start a session first before extending parking time.');
          }
          await extendDemoSession(activeSession.id, extendMinutes);
          setFeedback({
            kind: 'success',
            message: `Extended parking session by +${extendMinutes} minutes.`,
          });
          break;
        }
        case 'report_incorrect': {
          await submitUserReport({
            zoneId: zone.id,
            reportType: 'incorrect_info',
            notes: notes.trim() || 'Driver reported incorrect zone or bay information',
          });
          setFeedback({
            kind: 'success',
            message:
              'Incorrect information flagged. Zone marked UNKNOWN pending confirmation.',
          });
          setNotes('');
          break;
        }
      }
      setPendingConfirm(null);
    } catch (err) {
      setFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Action failed. Please retry.',
      });
      setPendingConfirm(null);
    } finally {
      setLoadingAction(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => toggleSaveZone(zone)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              isSaved
                ? 'border-teal-300 bg-teal-50 text-teal-800'
                : 'border-slate-200 bg-white text-navy-900 hover:bg-slate-50'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            {isSaved ? 'Saved' : 'Save Zone'}
          </button>
          <button
            type="button"
            onClick={() => navigate('/driver/map')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
          >
            <MapPin className="h-3.5 w-3.5 text-teal-400" />
            View on Map
          </button>
        </div>
      </div>

      <DemoDataBanner
        text={`Simulated record ${zone.code}. Bay counts and permit reference are demonstration placeholders.`}
      />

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

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Spec Sheet */}
        <div className="space-y-4 lg:col-span-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={zone.status} />
              <LegalBadge status={zone.legalStatus} />
              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                {zone.zoneType}
              </span>
            </div>

            <h1 className="mt-3 text-xl font-bold text-navy-900">{zone.name}</h1>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {zone.areaName}, Nagpur ·{' '}
              {haversineDistanceKm(
                NAGPUR_CENTER[1],
                NAGPUR_CENTER[0],
                zone.latitude,
                zone.longitude,
              )}{' '}
              km from city center ·{' '}
              {zone.vehicleSupport === 'both'
                ? 'Car & 2-Wheeler'
                : zone.vehicleSupport === 'two_wheeler'
                ? '2-Wheeler Only'
                : '4-Wheeler Only'}{' '}
              · {zone.lastUpdatedLabel} · Ref:{' '}
              <span className="font-mono font-semibold text-navy-800">
                {zone.permitPlaceholderRef}
              </span>
            </p>

            {zone.statusReason && (
              <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <span className="font-semibold text-navy-900">Status Reason: </span>
                {zone.statusReason}
              </p>
            )}

            {isRestricted && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-purple-200 bg-purple-50 px-3 py-2.5 text-xs text-purple-950">
                <Ban className="mt-0.5 h-4 w-4 shrink-0 text-purple-700" />
                <span>
                  Parking is not legally permitted or public access is unverified in this
                  zone. Check-in and vacancy reporting are disabled.
                </span>
              </div>
            )}

            {/* Availability Meter */}
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                <span className="text-navy-900">
                  Open Bays: {zone.availableSlots} / {zone.totalCapacity}
                </span>
                <span className="text-teal-800">{occupancyPct}% Occupied</span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded bg-slate-200">
                <div
                  className="h-full bg-teal-600 transition-all"
                  style={{ width: `${Math.min(100, occupancyPct)}%` }}
                />
              </div>

              <div className="mt-3 grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-white text-center">
                <div className="p-2.5">
                  <p className="text-[10px] font-semibold uppercase text-slate-400">
                    2-Wheeler
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-navy-900 tabular-nums">
                    {zone.twoWheelerSlots} open
                  </p>
                </div>
                <div className="p-2.5">
                  <p className="text-[10px] font-semibold uppercase text-slate-400">
                    4-Wheeler
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-navy-900 tabular-nums">
                    {zone.fourWheelerSlots} open
                  </p>
                </div>
                <div className="p-2.5">
                  <p className="text-[10px] font-semibold uppercase text-slate-400">
                    Tariff (Demo)
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-teal-700 tabular-nums">
                    ₹{zone.hourlyRateInr}/hr
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-navy-900">
                  <Clock className="h-3.5 w-3.5 text-teal-700" />
                  Permitted Hours
                </div>
                <p className="mt-1 text-xs text-slate-600">{zone.operatingHours}</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-navy-900">
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
                  Site Attributes
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {zone.amenities.map((a) => (
                    <span
                      key={a}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                    >
                      {a}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-slate-800 bg-navy-900 p-4 text-white">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BrainCircuit className="h-4 w-4 text-teal-400" />
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-300">
                      ML Parking Forecast ({forecastHorizon}m)
                    </p>
                    <p className="text-sm font-bold tabular-nums">
                      {loadingPrediction
                        ? 'Calculating forecast...'
                        : livePrediction
                        ? `Expected Availability: ~${livePrediction.predicted_free_spaces} open (${livePrediction.predicted_occupancy_pct}% occ.)`
                        : `Projected Occupancy: ${zone.aiPredictedOccupancy30m}%`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 rounded-lg bg-white/10 p-0.5">
                  {([15, 30, 60] as const).map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setForecastHorizon(h)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                        forecastHorizon === h
                          ? 'bg-teal-500 text-navy-950'
                          : 'text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      {h}m
                    </button>
                  ))}
                </div>
              </div>

              {livePrediction && (
                <div className="mt-3 space-y-1.5 border-t border-white/10 pt-2.5 text-[11px] text-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Expected Demand:{' '}
                      <strong className="uppercase text-teal-300">
                        {livePrediction.expected_demand.replace('_', ' ')}
                      </strong>{' '}
                      · Baseline: {livePrediction.baseline_occupancy_pct}%
                    </span>
                    <span className="rounded border border-white/15 bg-white/10 px-2 py-0.5 font-semibold text-teal-300 tabular-nums">
                      {Math.round(livePrediction.confidence_score * 100)}% (±
                      {livePrediction.uncertainty_margin_pct}%) ·{' '}
                      {livePrediction.confidence_justified ? 'Justified' : 'Uncertain'}
                    </span>
                  </div>
                  <p className="text-slate-300 tabular-nums">
                    Prediction For: {new Date(livePrediction.predicted_for).toLocaleTimeString()} ·{' '}
                    Model: {livePrediction.model_version} · Status: {livePrediction.data_status}
                  </p>
                  <p className="text-slate-300">{livePrediction.justification_reason}</p>
                  <p className="text-[10px] text-amber-300">
                    {livePrediction.accuracy_disclaimer}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Interactive Session & Reporting Actions */}
        <div className="space-y-4 lg:col-span-6">
          {/* Selector & Park Here Panel */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-navy-900">
              Parking Session & Duration Controls
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Includes a 30-minute grace period after expected end time. Expired sessions
              set zone to UNKNOWN unless vacancy is independently confirmed.
            </p>

            {/* Zone Selector */}
            <div className="mt-3">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Parking Zone
              </label>
              <select
                value={zone.id}
                onChange={(e) => {
                  setSelectedZoneId(e.target.value);
                  navigate(`/driver/zones/${e.target.value}`);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-navy-900 outline-none focus:border-teal-600"
              >
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name} ({z.areaName}) — {z.status.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            {/* Vehicle Type */}
            <div className="mt-3">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Vehicle Type
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['4-Wheeler', '2-Wheeler'] as const).map((vt) => (
                  <button
                    key={vt}
                    type="button"
                    onClick={() => setVehicleType(vt)}
                    className={`rounded-lg border py-2 text-xs font-semibold transition ${
                      vehicleType === vt
                        ? 'border-teal-600 bg-teal-50 text-teal-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {vt}
                  </button>
                ))}
              </div>
            </div>

            {/* Expected Parking Duration */}
            <div className="mt-3">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Expected Parking Duration
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {DURATION_PRESETS.map((p) => (
                  <button
                    key={p.minutes}
                    type="button"
                    onClick={() => setDurationPreset(p.minutes)}
                    className={`rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                      durationPreset === p.minutes
                        ? 'border-navy-900 bg-navy-900 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setDurationPreset('custom')}
                  className={`rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                    durationPreset === 'custom'
                      ? 'border-navy-900 bg-navy-900 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Custom
                </button>
              </div>
              {durationPreset === 'custom' && (
                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="number"
                    min={5}
                    max={1440}
                    value={customMinutes}
                    onChange={(e) => setCustomMinutes(e.target.value)}
                    className="w-28 rounded-lg border border-slate-300 px-3 py-1.5 text-xs tabular-nums outline-none focus:border-teal-600"
                  />
                  <span className="text-xs text-slate-500">minutes (5 – 1440)</span>
                </div>
              )}
            </div>

            {/* Primary Session Action Buttons */}
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={isRestricted || zone.status === 'occupied' || loadingAction}
                onClick={() =>
                  setPendingConfirm({
                    type: 'park_here',
                    title: 'Confirm "I parked here"',
                    summary: `Start ${vehicleType} session at ${zone.name} for ${effectiveDuration} minutes (30-min grace period after expected end).`,
                  })
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <Play className="h-3.5 w-3.5" />
                I parked here
              </button>

              <div className="flex gap-1.5">
                <select
                  value={leavingWindowMinutes}
                  onChange={(e) => setLeavingWindowMinutes(Number(e.target.value))}
                  disabled={isRestricted || loadingAction}
                  aria-label="Estimated departure window"
                  className="rounded-lg border border-orange-300 bg-orange-50 px-2 py-2 text-xs font-semibold text-orange-900"
                >
                  <option value={5}>5m window</option>
                  <option value={10}>10m window</option>
                  <option value={15}>15m window</option>
                </select>
                <button
                  type="button"
                  disabled={isRestricted || loadingAction}
                  onClick={() =>
                    setPendingConfirm({
                      type: 'im_leaving',
                      title: 'Confirm "I\'m leaving"',
                      summary: `Broadcast an estimated ${leavingWindowMinutes}-minute departure window at ${zone.name}. This notifies nearby users but does not guarantee a reservation.`,
                    })
                  }
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-3.5 py-2.5 text-xs font-semibold text-orange-900 hover:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  I'm leaving
                </button>
              </div>
            </div>

            {/* Extend Active Session */}
            {activeSession && (
              <div className="mt-3 rounded-lg border border-teal-200 bg-teal-50/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-navy-900">
                      Active Session ({activeSession.status.replace('_', ' ')})
                    </p>
                    <p className="text-[11px] text-slate-600 tabular-nums">
                      Expected end:{' '}
                      {new Date(activeSession.expectedEndAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · Grace until:{' '}
                      {new Date(activeSession.graceEndsAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={extendMinutes}
                      onChange={(e) => setExtendMinutes(Number(e.target.value))}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                    >
                      <option value={10}>+10 min</option>
                      <option value={30}>+30 min</option>
                      <option value={60}>+1 hour</option>
                    </select>
                    <button
                      type="button"
                      disabled={loadingAction}
                      onClick={() =>
                        setPendingConfirm({
                          type: 'extend',
                          title: 'Confirm "Extend parking time"',
                          summary: `Extend your session at ${zone.name} by +${extendMinutes} minutes.`,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
                    >
                      <PlusCircle className="h-3.5 w-3.5 text-teal-400" />
                      Extend parking time
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Live Exit Signal Network Claims */}
          {(() => {
            const zoneClaims = vacancyClaims.filter(
              (c) => c.zoneId === zone.id && c.status === 'active',
            );
            if (zoneClaims.length === 0) return null;
            return (
              <div className="rounded-xl border border-orange-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-navy-900">
                    Exit Signal Network ({zoneClaims.length} Active)
                  </h2>
                  <span className="rounded border border-orange-200 bg-orange-50 px-2 py-0.5 text-[10px] font-bold uppercase text-orange-800">
                    Not Guaranteed
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Potential vacancy signals only — spaces are not marked AVAILABLE until
                  actual departure is confirmed.
                </p>

                <div className="mt-3 space-y-2.5">
                  {zoneClaims.map((claim) => {
                    const isOwner =
                      currentUserId !== null ? claim.userId === currentUserId : claim.userId === 0;
                    return (
                      <div
                        key={claim.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-navy-900">
                              {claim.vehicleType} leaving in ~{claim.estimatedWindowMinutes}{' '}
                              mins
                            </p>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              Est. vacate:{' '}
                              {new Date(claim.expectedVacateAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}{' '}
                              · {claim.interestedCount} interested driver(s)
                            </p>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {!isOwner && (
                              <button
                                type="button"
                                disabled={claim.userHasInterest}
                                onClick={() => expressVacancyInterest(claim.id)}
                                className="rounded-lg bg-navy-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-navy-800 disabled:bg-teal-700"
                              >
                                {claim.userHasInterest ? 'Interest Sent' : 'Express Interest'}
                              </button>
                            )}
                            {isOwner && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => confirmVacancyDeparture(claim.id)}
                                  className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                                >
                                  Confirm Vacated
                                </button>
                                <button
                                  type="button"
                                  onClick={() => cancelVacancySignal(claim.id)}
                                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                                >
                                  Cancel Signal
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Crowd Status Reporting Actions */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <Flag className="h-4 w-4 text-teal-700" />
              <h2 className="text-sm font-bold text-navy-900">
                Crowd Status & Accuracy Reports
              </h2>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Observed Free Spaces (for Report Available)
                </label>
                <input
                  type="number"
                  min={1}
                  max={zone.totalCapacity}
                  value={reportedFreeSpaces}
                  onChange={(e) => setReportedFreeSpaces(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs tabular-nums outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Optional Note
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional observation..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-teal-600"
                />
              </div>
            </div>

            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <button
                type="button"
                disabled={loadingAction}
                onClick={() =>
                  setPendingConfirm({
                    type: 'report_available',
                    title: 'Confirm "Report available"',
                    summary: `Report ~${Math.max(1, Number(reportedFreeSpaces) || 1)} free space(s) at ${zone.name}.`,
                  })
                }
                className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                Report available
              </button>

              <button
                type="button"
                disabled={loadingAction}
                onClick={() =>
                  setPendingConfirm({
                    type: 'report_occupied',
                    title: 'Confirm "Report occupied"',
                    summary: `Report ${zone.name} as occupied / full.`,
                  })
                }
                className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100"
              >
                Report occupied
              </button>

              <button
                type="button"
                disabled={loadingAction}
                onClick={() =>
                  setPendingConfirm({
                    type: 'report_incorrect',
                    title: 'Confirm "Report incorrect information"',
                    summary: `Flag ${zone.name} for municipal review and set status to UNKNOWN until verified.`,
                  })
                }
                className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Report incorrect info
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Modal */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-floating">
            <h3 className="text-sm font-bold text-navy-900">{pendingConfirm.title}</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              {pendingConfirm.summary}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={loadingAction}
                onClick={() => setPendingConfirm(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={loadingAction}
                onClick={executeConfirmedAction}
                className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
              >
                {loadingAction && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {loadingAction ? 'Processing...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
