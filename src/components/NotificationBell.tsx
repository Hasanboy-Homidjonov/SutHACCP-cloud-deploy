'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck, AlertTriangle, Info, AlertOctagon } from 'lucide-react';
import type { Role } from '@/modules/auth/rbac';

interface NotificationItem {
  id: string;
  severity: string;
  title: string;
  body: string;
  href: string;
  is_read: boolean;
  created_at: string;
}

export function NotificationBell({ role }: { role: Role }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const loadNotifications = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store', signal });
      if (!res.ok) return;
      const data = (await res.json()) as {
        notifications?: NotificationItem[];
        unreadCount?: number;
      };
      setItems(data.notifications || []);
      setUnreadCount(data.unreadCount ?? 0);
    } catch {
      // Ignore abort or transient fetch errors
    }
  }, []);

  useEffect(() => {
    let activeAc = new AbortController();
    void loadNotifications(activeAc.signal);

    const refreshSafe = () => {
      activeAc.abort();
      activeAc = new AbortController();
      void loadNotifications(activeAc.signal);
    };

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshSafe();
      }
    }, 30_000);

    window.addEventListener('haccp-notifications-refresh', refreshSafe);

    return () => {
      activeAc.abort();
      clearInterval(timer);
      window.removeEventListener('haccp-notifications-refresh', refreshSafe);
    };
  }, [loadNotifications]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  async function markOneRead(item: NotificationItem) {
    setOpen(false);
    if (!item.is_read && role !== 'AUDITOR' && role !== 'SUPER_ADMIN') {
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, is_read: true } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
      void fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id }),
      });
    }
    router.push(item.href);
  }

  async function markAllRead() {
    if (role === 'AUDITOR' || role === 'SUPER_ADMIN') return;
    setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
    setUnreadCount(0);
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markAll: true }),
    });
  }

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadNotifications();
        }}
        aria-label="Bildirishnomalar"
        title="Bildirishnomalar"
        className="relative rounded-xl border border-gray-200 bg-white p-2 text-gray-700 hover:bg-gray-100"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="sb-pop absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-extrabold text-white shadow-xs">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="sb-slide-down absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl sm:w-96">
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
            <div>
              <div className="text-sm font-bold text-gray-900">Bildirishnomalar</div>
              <div className="text-[11px] text-gray-500">
                Yangi xabarlar: {unreadCount} ta
              </div>
            </div>
            {unreadCount > 0 && role !== 'AUDITOR' && role !== 'SUPER_ADMIN' && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#185FA5] hover:bg-blue-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Hammasini o‘qish
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-gray-100">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-gray-500">
                Hozircha bildirishnomalar yo‘q.
              </div>
            ) : (
              items.map((item) => {
                const Icon =
                  item.severity === 'CRITICAL'
                    ? AlertOctagon
                    : item.severity === 'WARNING'
                      ? AlertTriangle
                      : Info;
                const iconColor =
                  item.severity === 'CRITICAL'
                    ? 'text-rose-600 bg-rose-50'
                    : item.severity === 'WARNING'
                      ? 'text-amber-600 bg-amber-50'
                      : 'text-[#185FA5] bg-blue-50';

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void markOneRead(item)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-gray-50 ${
                      !item.is_read ? 'bg-blue-50/40' : ''
                    }`}
                  >
                    <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${iconColor}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-gray-900">
                          {item.title}
                        </span>
                        {!item.is_read && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-[#185FA5]" />
                        )}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-xs text-gray-600">{item.body}</p>
                      <span className="mt-1 block text-[10px] text-gray-400">
                        {new Date(item.created_at).toLocaleString('uz-UZ', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
