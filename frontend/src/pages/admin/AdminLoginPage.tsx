import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react';
import { useParkMind } from '@/services/ParkMindContext';
import { DemoDataBanner } from '@/components/common/DemoDataBanner';

export const AdminLoginPage: React.FC = () => {
  const { loginWithBackend } = useParkMind();
  const navigate = useNavigate();

  const [email, setEmail] = useState('admin.demo@parkmind.example.com');
  const [password, setPassword] = useState('admin123');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await loginWithBackend(email, password, 'admin');
      navigate('/admin/overview');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Admin authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-100 px-4 py-10">
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-800 bg-navy-900 px-6 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-teal-400" />
            <div>
              <h1 className="text-sm font-bold">PARKMIND Municipal Console</h1>
              <p className="text-[11px] text-slate-300">Nagpur Pilot Operations</p>
            </div>
          </div>
          <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[10px] text-slate-200">
            ADMIN
          </span>
        </div>

        <div className="p-6">
          <DemoDataBanner text="Demo admin login: admin.demo@parkmind.example.com / admin123" />

          {errorMsg && (
            <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Municipal Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-navy-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Passcode
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-navy-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-800 disabled:opacity-60"
            >
              {submitting ? 'Authenticating...' : 'Sign In to Municipal Console'}
              <ArrowRight className="h-4 w-4 text-teal-400" />
            </button>
          </form>

          <div className="mt-5 border-t border-slate-100 pt-4 text-center">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-navy-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Driver Sign In
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
