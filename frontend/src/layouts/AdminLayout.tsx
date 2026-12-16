import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  BrainCircuit,
  Car,
  Flame,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MessageSquareWarning,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import { useParkMind } from '@/services/ParkMindContext';
import { DemoDataBanner } from '@/components/common/DemoDataBanner';

export const AdminLayout: React.FC = () => {
  const { reports, simulateLiveRefresh, logout, wsStatus } = useParkMind();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const pendingReports = reports.filter((r) => r.status === 'pending').length;

  const links = [
    { to: '/admin/overview', label: 'Overview', icon: LayoutDashboard },
    { to: '/admin/map', label: 'Admin Map', icon: Car },
    { to: '/admin/zones', label: 'Zone Management', icon: MapPin },
    { to: '/admin/analytics', label: 'Occupancy Analytics', icon: BarChart3 },
    {
      to: '/admin/reports',
      label: 'User Reports',
      icon: MessageSquareWarning,
      badge: pendingReports,
    },
    { to: '/admin/heatmap', label: 'Demand Heatmap', icon: Flame },
    { to: '/admin/predictions', label: 'Prediction Analytics', icon: BrainCircuit },
    { to: '/admin/settings', label: 'Settings', icon: Settings },
  ];

  const SidebarContent = (
    <div className="flex h-full flex-col border-r border-slate-800 bg-navy-900 text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
        <button
          type="button"
          onClick={() => navigate('/admin/overview')}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-xs font-extrabold text-white">
            P
          </div>
          <div>
            <p className="text-xs font-bold tracking-tight">PARKMIND</p>
            <p className="text-[10px] text-slate-400">Municipal Ops Console</p>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded p-1 text-slate-400 hover:bg-white/10 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="border-b border-white/10 px-4 py-2.5">
        <p className="font-mono text-[10px] uppercase tracking-wider text-teal-400">
          Pilot Region
        </p>
        <p className="mt-0.5 text-[11px] font-medium text-slate-300">
          Nagpur · 5 Corridors
        </p>
      </div>

      <nav className="flex-1 space-y-0.5 px-2.5 py-3">
        {links.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition ${
                  isActive
                    ? 'bg-teal-600 text-white font-semibold'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4" />
                {item.label}
              </span>
              {item.badge ? (
                <span className="rounded bg-orange-500 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                  {item.badge}
                </span>
              ) : null}
            </NavLink>
          );
        })}
      </nav>

      <div className="space-y-1.5 border-t border-white/10 p-3">
        <button
          type="button"
          onClick={() => navigate('/driver/home')}
          className="flex w-full items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-white/15"
        >
          <Car className="h-3.5 w-3.5 text-teal-400" />
          Driver View
        </button>
        <button
          type="button"
          onClick={() => {
            logout();
            navigate('/admin/login');
          }}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 hover:bg-white/10 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-100 text-navy-900">
      <aside className="hidden w-60 shrink-0 lg:block">{SidebarContent}</aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-60 shadow-floating">{SidebarContent}</div>
          <div
            className="flex-1 bg-slate-950/50"
            onClick={() => setSidebarOpen(false)}
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
          <div className="flex h-12 items-center justify-between px-4 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="rounded-lg border border-slate-200 p-1.5 text-navy-900 hover:bg-slate-50 lg:hidden"
                aria-label="Open admin navigation"
              >
                <Menu className="h-4 w-4" />
              </button>
              <DemoDataBanner compact />
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                  wsStatus === 'live'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-slate-100 text-slate-600'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    wsStatus === 'live' ? 'animate-pulse bg-emerald-600' : 'bg-slate-400'
                  }`}
                />
                {wsStatus === 'live' ? 'WS Live' : 'WS Offline'}
              </span>
            </div>

            <button
              type="button"
              onClick={simulateLiveRefresh}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5 text-teal-700" />
              Refresh Telemetry
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
