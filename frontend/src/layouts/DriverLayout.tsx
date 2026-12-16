import React, { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Bookmark,
  Clock,
  Home,
  LogOut,
  Map as MapIcon,
  Menu,
  ShieldAlert,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useParkMind } from '@/services/ParkMindContext';
import { DemoDataBanner } from '@/components/common/DemoDataBanner';

export const DriverLayout: React.FC = () => {
  const { notifications, logout, sessions, wsStatus } = useParkMind();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const activeSessionsCount = sessions.filter((s) => s.status === 'active').length;
  const isFullMapView =
    location.pathname === '/driver/map' || location.pathname === '/driver/home';

  const navItems = [
    { to: '/driver/home', label: 'Explore', icon: Home },
    { to: '/driver/map', label: 'Map', icon: MapIcon },
    { to: '/driver/sessions', label: 'Sessions', icon: Clock, badge: activeSessionsCount },
    { to: '/driver/saved', label: 'Saved', icon: Bookmark },
    { to: '/driver/profile', label: 'Account', icon: User },
  ];

  const drawerExtraItems = [
    { to: '/driver/notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
    { to: '/driver/emergency', label: 'Emergency Info', icon: ShieldAlert },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-slate-100 text-navy-900">
      {/* Crisp Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-13 max-w-full items-center justify-between px-3 py-2 sm:px-5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/driver/home')}
              className="flex items-center gap-2 text-left"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy-900 text-xs font-extrabold text-teal-400">
                P
              </div>
              <div className="leading-tight">
                <span className="block text-sm font-bold tracking-tight text-navy-900">
                  PARKMIND
                </span>
                <span className="block text-[10px] font-medium text-slate-500">
                  Nagpur Pilot
                </span>
              </div>
            </button>
            <div className="hidden items-center gap-2 sm:flex">
              <DemoDataBanner compact />
              <span
                title={`WebSocket status: ${wsStatus}`}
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
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-1 lg:flex">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? 'bg-navy-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-navy-900'
                    }`
                  }
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                  {item.badge ? (
                    <span className="rounded bg-teal-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </NavLink>
              );
            })}
          </nav>

          {/* Right Utilities */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => navigate('/driver/notifications')}
              className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-teal-600 px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => navigate('/driver/emergency')}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-rose-600 hover:bg-rose-50"
              aria-label="Emergency Information"
              title="Emergency Information"
            >
              <ShieldAlert className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-navy-900 hover:bg-slate-50 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin/login')}
              className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-100 lg:inline-flex"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
              Admin
            </button>
            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/');
              }}
              className="hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-navy-900 lg:flex"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`flex-1 ${
          isFullMapView
            ? 'pb-14 lg:pb-0'
            : 'mx-auto w-full max-w-6xl px-3 pb-20 pt-5 sm:px-6 lg:pb-8'
        }`}
      >
        <Outlet />
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white px-2 py-1 lg:hidden">
        <div className="mx-auto flex max-w-md items-center justify-around">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `relative flex flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-[10px] font-semibold transition ${
                    isActive ? 'text-teal-700' : 'text-slate-500 hover:text-navy-900'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
                {item.badge ? (
                  <span className="absolute right-1.5 top-0 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-teal-600 px-1 text-[9px] font-bold text-white">
                    {item.badge}
                  </span>
                ) : null}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Mobile Drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 lg:hidden">
          <div className="flex h-full w-68 flex-col bg-white p-4 shadow-floating">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <p className="text-sm font-bold text-navy-900">PARKMIND</p>
                <p className="text-[11px] text-slate-500">Driver Navigation</p>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 space-y-1">
              {[...navItems, ...drawerExtraItems].map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold transition ${
                        isActive
                          ? 'bg-navy-900 text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`
                    }
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </span>
                    {'badge' in item && item.badge ? (
                      <span className="rounded bg-teal-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {item.badge}
                      </span>
                    ) : null}
                  </NavLink>
                );
              })}
            </div>

            <div className="mt-auto space-y-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  navigate('/admin/login');
                }}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-navy-900"
              >
                <ShieldCheck className="h-4 w-4 text-teal-700" />
                Municipal Admin Portal
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  logout();
                  navigate('/');
                }}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
