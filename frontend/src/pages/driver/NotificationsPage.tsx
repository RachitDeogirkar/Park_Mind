import React, { useState } from 'react';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { useParkMind } from '@/services/ParkMindContext';

export const NotificationsPage: React.FC = () => {
  const {
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
  } = useParkMind();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const visible =
    filter === 'unread' ? notifications.filter((n) => !n.read) : notifications;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-navy-900">Notifications</h1>
          <p className="text-xs text-slate-500">
            Simulated parking alerts, session updates, and forecast notices.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={markAllNotificationsRead}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
          >
            <CheckCheck className="h-3.5 w-3.5 text-teal-700" />
            Mark All Read
          </button>
          <button
            type="button"
            onClick={clearNotifications}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>
      </div>

      <div className="flex gap-1.5">
        {(['all', 'unread'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
              filter === tab
                ? 'bg-navy-900 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab} (
            {tab === 'all'
              ? notifications.length
              : notifications.filter((n) => !n.read).length}
            )
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Bell className="mx-auto h-7 w-7 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-navy-900">No notifications</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {visible.map((notif) => (
            <div
              key={notif.id}
              onClick={() => markNotificationRead(notif.id)}
              className={`flex cursor-pointer items-start justify-between gap-3 p-4 transition ${
                notif.read ? 'bg-white' : 'bg-teal-50/40'
              }`}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    notif.read ? 'bg-slate-300' : 'bg-teal-600'
                  }`}
                />
                <div>
                  <p className="text-xs font-bold text-navy-900">{notif.title}</p>
                  <p className="mt-0.5 text-xs text-slate-600">{notif.message}</p>
                </div>
              </div>
              <span className="shrink-0 text-[11px] text-slate-400">
                {notif.timestamp}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
