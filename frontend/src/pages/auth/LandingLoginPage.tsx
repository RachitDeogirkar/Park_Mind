import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, MapPin, ShieldCheck } from 'lucide-react';
import { useParkMind } from '@/services/ParkMindContext';
import { PILOT_AREAS } from '@/services/demoData';
import { DemoDataBanner } from '@/components/common/DemoDataBanner';

export const LandingLoginPage: React.FC = () => {
  const { loginWithBackend, registerWithBackend, apiConnected } = useParkMind();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('Aarav Deshmukh');
  const [email, setEmail] = useState('driver.demo@parkmind.example.com');
  const [password, setPassword] = useState('driver123');
  const [vehiclePlate, setVehiclePlate] = useState('MH-31-DEMO-01');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const role = await loginWithBackend(email, password, 'driver');
        navigate(role === 'admin' ? '/admin/overview' : '/driver/home');
      } else {
        await registerWithBackend({
          full_name: name,
          email,
          password,
          vehicle_plate: vehiclePlate,
        });
        navigate('/driver/home');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to authenticate');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 lg:flex-row">
      {/* Left Operational Context Column */}
      <div className="flex flex-col justify-between bg-navy-900 px-6 py-8 text-white sm:px-10 lg:w-[46%] lg:px-12 lg:py-10">
        <div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-600 text-sm font-extrabold text-white">
                P
              </div>
              <div>
                <span className="block text-sm font-bold tracking-tight">PARKMIND</span>
                <span className="block text-[11px] text-slate-400">
                  Nagpur Urban Parking System
                </span>
              </div>
            </div>
            <span className="rounded border border-white/15 px-2 py-0.5 font-mono text-[10px] text-slate-300">
              {apiConnected ? 'API ONLINE' : 'DEMO FALLBACK'}
            </span>
          </div>

          <div className="mt-10 max-w-md space-y-4">
            <h1 className="text-2xl font-bold leading-snug tracking-tight sm:text-3xl">
              Find verified parking bays across Nagpur pilot zones.
            </h1>
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              Check simulated bay availability, inspect legal verification status,
              preview routes on OpenStreetMap, and view 30-minute arrival occupancy
              estimates.
            </p>
          </div>

          <div className="mt-8 overflow-hidden rounded-xl border border-white/10 bg-navy-950/40">
            <div className="border-b border-white/10 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Active Pilot Corridors · Nagpur, MH
            </div>
            <div className="divide-y divide-white/10">
              {PILOT_AREAS.map((area) => (
                <div
                  key={area.id}
                  className="flex items-center justify-between px-4 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 text-teal-400" />
                    <span className="font-semibold text-white">{area.name}</span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {area.center[1].toFixed(3)}°N, {area.center[0].toFixed(3)}°E
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <p className="mt-8 text-[11px] text-slate-400">
          All seeded zones are marked SIMULATED and are not verified public parking.
        </p>
      </div>

      {/* Right Sign-In Surface */}
      <div className="flex flex-1 flex-col justify-center px-6 py-10 sm:px-12">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-navy-900">
                {mode === 'login' ? 'Driver Sign In' : 'Create Driver Account'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {apiConnected
                  ? 'Connected to PARKMIND FastAPI backend'
                  : 'Local demo fallback active when API is offline'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/admin/login')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 shadow-sm hover:bg-slate-50"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
              Admin Portal
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {(['login', 'register'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setMode(tab);
                    setErrorMsg(null);
                  }}
                  className={`flex-1 rounded-md py-1.5 text-xs font-semibold capitalize transition ${
                    mode === tab
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-slate-500 hover:text-navy-900'
                  }`}
                >
                  {tab === 'login' ? 'Sign In' : 'Register'}
                </button>
              ))}
            </div>

            <DemoDataBanner text="Demo driver login: driver.demo@parkmind.example.com / driver123" />

            {errorMsg && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              {mode === 'register' && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 outline-none focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Vehicle Plate (Optional)
                    </label>
                    <input
                      type="text"
                      value={vehiclePlate}
                      onChange={(e) => setVehiclePlate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-navy-900 outline-none focus:border-teal-600"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 outline-none focus:border-teal-600"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:opacity-60"
              >
                {submitting
                  ? 'Signing in...'
                  : mode === 'login'
                  ? 'Continue to Driver Map'
                  : 'Create Account & Continue'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
