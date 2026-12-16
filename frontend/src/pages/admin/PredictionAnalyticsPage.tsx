import React, { useCallback, useEffect, useState } from 'react';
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
  BrainCircuit,
  Clock,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  apiAdminFetchPredictionAnalytics,
  apiAdminRetrainPredictionModel,
  apiFetchPredictionHistory,
  apiRequestPrediction,
  type ApiAdminPredictionAnalyticsDto,
  type ApiPredictionDetailDto,
  type ApiPredictionHistoryDto,
} from '@/services/api';
import { useParkMind } from '@/services/ParkMindContext';
import { DemoDataBanner } from '@/components/common/DemoDataBanner';

const HORIZON_OPTIONS = [15, 30, 60, 120] as const;

const demandBadgeClass = (tier: string): string => {
  switch (tier) {
    case 'low':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'moderate':
      return 'bg-sky-100 text-sky-800 border-sky-200';
    case 'high':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'very_high':
    case 'restricted':
      return 'bg-rose-100 text-rose-800 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
};

export const PredictionAnalyticsPage: React.FC = () => {
  const { zones, pushToast } = useParkMind();
  const [horizonMinutes, setHorizonMinutes] = useState<number>(30);
  const [analytics, setAnalytics] = useState<ApiAdminPredictionAnalyticsDto | null>(null);
  const [history, setHistory] = useState<ApiPredictionHistoryDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [retraining, setRetraining] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedZoneId, setSelectedZoneId] = useState<string>('');
  const [activePrediction, setActivePrediction] = useState<ApiPredictionDetailDto | null>(null);
  const [predicting, setPredicting] = useState<boolean>(false);

  useEffect(() => {
    if (!selectedZoneId && zones.length > 0) {
      setSelectedZoneId(zones[0].id);
    }
  }, [zones, selectedZoneId]);

  const loadAnalyticsAndHistory = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [evalRes, histRes] = await Promise.all([
        apiAdminFetchPredictionAnalytics(horizonMinutes),
        apiFetchPredictionHistory(undefined, 15),
      ]);
      setAnalytics(evalRes);
      setHistory(histRes);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load ML prediction analytics.');
    } finally {
      setLoading(false);
    }
  }, [horizonMinutes]);

  useEffect(() => {
    void loadAnalyticsAndHistory();
  }, [loadAnalyticsAndHistory]);

  const handleRetrain = async () => {
    setRetraining(true);
    setErrorMsg(null);
    try {
      const evalRes = await apiAdminRetrainPredictionModel(horizonMinutes);
      setAnalytics(evalRes);
      const histRes = await apiFetchPredictionHistory(undefined, 15);
      setHistory(histRes);
      pushToast(
        'Random Forest retrained',
        `Chronological time-split MAE ${evalRes.simulated_mae_pct}% vs baseline ${evalRes.baseline_mae_pct}%.`,
        'success',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Retraining failed.';
      setErrorMsg(msg);
      pushToast('Retrain failed', msg, 'warning');
    } finally {
      setRetraining(false);
    }
  };

  const handleRequestPrediction = async () => {
    const zid = Number(selectedZoneId);
    if (!Number.isFinite(zid) || zid <= 0) return;
    setPredicting(true);
    try {
      const res = await apiRequestPrediction(zid, horizonMinutes);
      setActivePrediction(res);
      const histRes = await apiFetchPredictionHistory(undefined, 15);
      setHistory(histRes);
      pushToast(
        'Prediction generated',
        `${res.zone_name}: ~${res.predicted_free_spaces} free spaces (${res.predicted_occupancy_pct}% occ.)`,
        'info',
      );
    } catch (err) {
      pushToast(
        'Prediction request failed',
        err instanceof Error ? err.message : 'Unable to run forecast',
        'warning',
      );
    } finally {
      setPredicting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-navy-900">
            Prediction Analytics (Random Forest &amp; Same-Hour Baseline)
          </h1>
          <p className="text-xs text-slate-500">
            Chronological time-based validation, baseline comparison, zone MAE, and on-demand forecasting
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
            {HORIZON_OPTIONS.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setHorizonMinutes(h)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                  horizonMinutes === h
                    ? 'bg-navy-900 text-white'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                {h}m
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={retraining || loading}
            onClick={handleRetrain}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${retraining ? 'animate-spin' : ''}`} />
            {retraining ? 'Retraining...' : 'Retrain & Evaluate'}
          </button>
        </div>
      </div>

      <DemoDataBanner
        text={
          analytics?.accuracy_disclaimer ??
          'Trained on synthetic Nagpur pilot curves (SIMULATED). Predictions based on synthetic data do NOT demonstrate real-world accuracy.'
        }
      />

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Top Evaluation KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Random Forest MAE
            </p>
            <BrainCircuit className="h-4 w-4 text-teal-700" />
          </div>
          <p className="mt-1.5 text-xl font-bold text-navy-900 tabular-nums">
            {analytics ? `${analytics.simulated_mae_pct}%` : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            Baseline MAE: {analytics ? `${analytics.baseline_mae_pct}%` : '—'} (
            {analytics && analytics.mae_improvement_over_baseline_pct >= 0
              ? `-${analytics.mae_improvement_over_baseline_pct}% error`
              : `${analytics?.mae_improvement_over_baseline_pct ?? 0}% delta`}
            )
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              RMSE &amp; R² (Time Holdout)
            </p>
            <Sparkles className="h-4 w-4 text-navy-700" />
          </div>
          <p className="mt-1.5 text-xl font-bold text-navy-900 tabular-nums">
            {analytics ? `${analytics.simulated_rmse_pct}% · R² ${analytics.simulated_r2}` : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            Baseline RMSE: {analytics ? `${analytics.baseline_rmse_pct}%` : '—'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Time-Based Validation Split
            </p>
            <Clock className="h-4 w-4 text-teal-700" />
          </div>
          <p className="mt-1.5 text-sm font-bold text-navy-900 tabular-nums">
            {analytics ? `${analytics.train_rows} train / ${analytics.test_rows} test rows` : '—'}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-slate-500">
            {analytics?.split_strategy ?? 'Chronological 80/20 split'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Model &amp; Data Status
            </p>
            <ShieldAlert className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-1.5 truncate text-sm font-bold text-navy-900">
            {analytics?.model_version ?? 'rf-nagpur-pilot-v1'}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-slate-500 tabular-nums">
            {analytics
              ? `${analytics.data_status} (${analytics.observed_rows} observed / ${analytics.synthetic_rows} synthetic)`
              : 'Loading...'}
          </p>
        </div>
      </div>

      {/* Interactive Prediction Request Panel */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-navy-900">
              Request Zone Forecast &amp; Confidence Check
            </h2>
            <p className="text-[11px] text-slate-500">
              Calls <code>POST /api/v1/predictions/predict</code> and persists to prediction history
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedZoneId}
              onChange={(e) => setSelectedZoneId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-navy-900"
              aria-label="Select parking zone for prediction"
            >
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.code} — {z.name} ({z.areaName})
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={predicting || !selectedZoneId}
              onClick={handleRequestPrediction}
              className="rounded-lg bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
            >
              {predicting ? 'Predicting...' : `Predict +${horizonMinutes}m`}
            </button>
          </div>
        </div>

        {activePrediction && (
          <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Expected Availability
              </p>
              <p className="mt-1 text-sm font-bold text-navy-900 tabular-nums">
                {activePrediction.predicted_free_spaces} / {activePrediction.estimated_capacity} bays open
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                {activePrediction.predicted_occupancy_pct}% occ (Baseline:{' '}
                {activePrediction.baseline_occupancy_pct}%)
              </p>
            </div>

            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Expected Demand
              </p>
              <span
                className={`mt-1 inline-block rounded border px-2 py-0.5 text-xs font-bold uppercase ${demandBadgeClass(
                  activePrediction.expected_demand,
                )}`}
              >
                {activePrediction.expected_demand.replace('_', ' ')}
              </span>
            </div>

            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Prediction Timestamp
              </p>
              <p className="mt-1 text-xs font-semibold text-navy-900 tabular-nums">
                Target: {new Date(activePrediction.predicted_for).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                Generated: {new Date(activePrediction.generated_at).toLocaleTimeString()}
              </p>
            </div>

            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Model &amp; Data Status
              </p>
              <p className="mt-1 text-xs font-semibold text-navy-900">
                {activePrediction.model_version}
              </p>
              <p className="text-[11px] text-slate-500">{activePrediction.data_status}</p>
            </div>

            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Confidence / Uncertainty
              </p>
              <p className="mt-1 text-xs font-bold text-navy-900 tabular-nums">
                {Math.round(activePrediction.confidence_score * 100)}% (±
                {activePrediction.uncertainty_margin_pct}%) ·{' '}
                {activePrediction.confidence_justified ? 'Justified' : 'Uncertain'}
              </p>
              <p className="text-[11px] text-slate-600">{activePrediction.justification_reason}</p>
            </div>
          </div>
        )}
      </div>

      {/* Main Evaluation Charts */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-7">
          <h2 className="text-sm font-bold text-navy-900">
            Prediction vs Actual vs Baseline Occupancy (%) — Time Holdout
          </h2>
          <p className="mb-3 text-[11px] text-slate-500">
            Held-out chronological window ({analytics?.test_rows ?? 0} samples) · Upper/lower uncertainty bounds included
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analytics?.prediction_vs_actual ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} unit="%" domain={[0, 100]} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line
                  type="monotone"
                  dataKey="actual_occupancy_pct"
                  name="Actual (Holdout)"
                  stroke="#0B1E3D"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="rf_predicted_pct"
                  name="Random Forest"
                  stroke="#0D9488"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="baseline_predicted_pct"
                  name="Same-Hour Baseline"
                  stroke="#F59E0B"
                  strokeWidth={1.8}
                  strokeDasharray="4 4"
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-5">
          <h2 className="text-sm font-bold text-navy-900">
            Random Forest Feature Importance (%)
          </h2>
          <p className="mb-3 text-[11px] text-slate-500">
            Learned feature weights from scikit-learn RandomForestRegressor
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.feature_importances ?? []} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" unit="%" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis
                  dataKey="feature"
                  type="category"
                  width={150}
                  tick={{ fontSize: 10, fill: '#0B1E3D' }}
                />
                <Tooltip />
                <Bar dataKey="importance_pct" name="Weight %" fill="#0D9488" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Historical 24-Hour Trend Chart */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-bold text-navy-900">
          Historical 24-Hour Diurnal Trend (Baseline vs Held-Out Actual vs RF)
        </h2>
        <p className="mb-3 text-[11px] text-slate-500">
          Hourly fleet profile comparing the training same-hour baseline against recent held-out window observations
        </p>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={analytics?.historical_trends ?? []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="hour" tick={{ fontSize: 11, fill: '#475569' }} />
              <YAxis tick={{ fontSize: 11, fill: '#475569' }} unit="%" domain={[0, 100]} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line
                type="monotone"
                dataKey="historical_baseline_pct"
                name="Historical Same-Hour Baseline"
                stroke="#64748B"
                strokeDasharray="4 4"
                strokeWidth={2}
              />
              <Line
                type="monotone"
                dataKey="recent_actual_pct"
                name="Recent Holdout Actual"
                stroke="#0B1E3D"
                strokeWidth={2}
              />
              <Line
                type="monotone"
                dataKey="rf_predicted_pct"
                name="RF Forecast"
                stroke="#0D9488"
                strokeWidth={2}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Model Performance by Zone + Baseline vs Observed Comparison */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:col-span-7">
          <div className="border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-bold text-navy-900">
              Model Performance by Zone (Chronological Holdout)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3 py-2">Zone</th>
                  <th className="px-3 py-2">RF MAE</th>
                  <th className="px-3 py-2">Baseline MAE</th>
                  <th className="px-3 py-2">Gain</th>
                  <th className="px-3 py-2">Actual Avg</th>
                  <th className="px-3 py-2">RF Avg</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(analytics?.zone_performance ?? []).map((zp) => (
                  <tr key={zp.zone_id} className="hover:bg-slate-50">
                    <td className="px-3 py-2">
                      <p className="font-semibold text-navy-900">{zp.zone_name}</p>
                      <p className="text-[10px] text-slate-500">
                        {zp.locality} · {zp.sample_count} hrs
                      </p>
                    </td>
                    <td className="px-3 py-2 font-bold text-teal-700 tabular-nums">
                      {zp.rf_mae_pct}%
                    </td>
                    <td className="px-3 py-2 text-slate-600 tabular-nums">
                      {zp.baseline_mae_pct}%
                    </td>
                    <td
                      className={`px-3 py-2 font-semibold tabular-nums ${
                        zp.mae_improvement_pct >= 0 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {zp.mae_improvement_pct >= 0
                        ? `-${zp.mae_improvement_pct}%`
                        : `+${Math.abs(zp.mae_improvement_pct)}%`}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{zp.actual_avg_pct}%</td>
                    <td className="px-3 py-2 tabular-nums">{zp.predicted_avg_pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:col-span-5">
          <div className="border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-bold text-navy-900">
              Same-Hour Baseline vs Live Observation
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3 py-2">Zone</th>
                  <th className="px-3 py-2">Baseline</th>
                  <th className="px-3 py-2">Observed</th>
                  <th className="px-3 py-2">Variance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(analytics?.baseline_vs_observed ?? []).map((row) => (
                  <tr key={row.zone_id} className="hover:bg-slate-50">
                    <td className="px-3 py-2">
                      <p className="font-semibold text-navy-900">{row.zone_code}</p>
                      <p className="text-[10px] text-slate-500">{row.locality}</p>
                    </td>
                    <td className="px-3 py-2 tabular-nums">{row.baseline_expected_pct}%</td>
                    <td className="px-3 py-2 tabular-nums">
                      {row.actual_recorded_pct !== null ? (
                        `${row.actual_recorded_pct}%`
                      ) : (
                        <span className="text-[10px] font-semibold text-slate-400">
                          UNKNOWN (No Obs)
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {row.variance_pct !== null ? (
                        <span
                          className={
                            row.variance_pct > 0 ? 'font-semibold text-amber-700' : 'text-teal-700'
                          }
                        >
                          {row.variance_pct > 0 ? `+${row.variance_pct}%` : `${row.variance_pct}%`}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Recent Prediction History */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-bold text-navy-900">
            Recent Persisted Prediction History
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-3 py-2">Zone</th>
                <th className="px-3 py-2">Horizon</th>
                <th className="px-3 py-2">Predicted Occ. / Free</th>
                <th className="px-3 py-2">Observed Occ.</th>
                <th className="px-3 py-2">Confidence</th>
                <th className="px-3 py-2">Model</th>
                <th className="px-3 py-2">Target Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-semibold text-navy-900">
                    {item.zone_name}{' '}
                    <span className="text-[10px] font-normal text-slate-500">
                      ({item.locality})
                    </span>
                  </td>
                  <td className="px-3 py-2 tabular-nums">+{item.horizon_minutes}m</td>
                  <td className="px-3 py-2 tabular-nums">
                    {item.predicted_occupancy_pct}% · {item.predicted_free_spaces} bays
                  </td>
                  <td className="px-3 py-2 tabular-nums">
                    {item.actual_observed_occupancy_pct !== null
                      ? `${item.actual_observed_occupancy_pct}%`
                      : 'Unknown'}
                  </td>
                  <td className="px-3 py-2 tabular-nums">
                    {Math.round(item.confidence_score * 100)}%
                  </td>
                  <td className="px-3 py-2 text-slate-600">{item.model_version}</td>
                  <td className="px-3 py-2 text-slate-500 tabular-nums">
                    {new Date(item.predicted_for).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
