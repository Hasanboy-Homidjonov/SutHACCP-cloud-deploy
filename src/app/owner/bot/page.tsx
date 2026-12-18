'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Bot,
  CheckCircle2,
  Clock,
  KeyRound,
  LogOut,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Users,
  Webhook,
} from 'lucide-react';

interface OwnerSummary {
  total_events: string;
  total_starts: string;
  linked_starts: string;
  unique_users: string;
  today_events: string;
  today_users: string;
  unauthorized_attempts: string;
}

interface BotUserRow {
  chat_id: string;
  telegram_username: string;
  first_name: string;
  last_name: string;
  language_code: string;
  events_count: string;
  starts_count: string;
  first_seen_at: string;
  last_seen_at: string;
  last_action: string;
  last_event_type: string;
}

interface BotEventRow {
  id: string;
  chat_id: string;
  telegram_username: string;
  first_name: string;
  last_name: string;
  language_code: string;
  event_type: string;
  action_text: string;
  session_code: string;
  created_at: string;
}

interface WebhookInfo {
  url: string;
  pendingUpdateCount: number;
  lastErrorMessage: string;
}

const EVENT_BADGE: Record<string, { label: string; cls: string }> = {
  START: { label: '/start bosdi', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  START_LINK: { label: 'Saytdan ulandi', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  LANG_CHANGE: { label: 'Til almashtirdi', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  ABOUT: { label: 'Ma’lumot oldi', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  COMMAND: { label: 'Buyruq', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  MESSAGE: { label: 'Xabar yozdi', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  UNAUTHORIZED_ADMIN_ATTEMPT: {
    label: 'Ruxsatsiz admin urinishi',
    cls: 'bg-red-50 text-red-700 border-red-200',
  },
};

function fmtTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('uz-UZ', {
      timeZone: 'Asia/Tashkent',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function OwnerBotAdminPage() {
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [botUsername, setBotUsername] = useState('HACCPManagerBot');
  const [ownerChatMask, setOwnerChatMask] = useState('703****289');
  const [ownerChatId, setOwnerChatId] = useState('');
  const [webhookInfo, setWebhookInfo] = useState<WebhookInfo | null>(null);
  const [summary, setSummary] = useState<OwnerSummary | null>(null);
  const [users, setUsers] = useState<BotUserRow[]>([]);
  const [events, setEvents] = useState<BotEventRow[]>([]);

  const [otpCode, setOtpCode] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authMsg, setAuthMsg] = useState('');
  const [authErr, setAuthErr] = useState('');

  const [filterChatId, setFilterChatId] = useState('');
  const [filterType, setFilterType] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [webhookBusy, setWebhookBusy] = useState(false);

  const loadData = useCallback(async () => {
    const qs = new URLSearchParams();
    if (filterChatId) qs.set('chatId', filterChatId);
    if (filterType) qs.set('eventType', filterType);
    if (searchQ.trim()) qs.set('q', searchQ.trim());

    const res = await fetch(`/api/owner/telegram-activity?${qs.toString()}`, { cache: 'no-store' });
    const json = await res.json().catch(() => ({}));
    if (res.status === 401 || !json.authenticated) {
      setAuthenticated(false);
      if (json.botUsername) setBotUsername(json.botUsername);
      if (json.ownerChatMask) setOwnerChatMask(json.ownerChatMask);
      setLoading(false);
      return;
    }
    setAuthenticated(true);
    setOwnerChatId(json.ownerChatId || '');
    setBotUsername(json.botUsername || 'HACCPManagerBot');
    setWebhookInfo(json.webhookInfo ?? null);
    setSummary(json.summary ?? null);
    setUsers(json.users ?? []);
    setEvents(json.events ?? []);
    setLoading(false);
  }, [filterChatId, filterType, searchQ]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlToken = (params.get('token') || '').trim();
    if (urlToken) {
      fetch('/api/owner/telegram-activity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify_token', token: urlToken }),
      })
        .then(async (r) => {
          window.history.replaceState({}, '', '/owner/bot');
          if (!r.ok) {
            const j = await r.json().catch(() => ({}));
            setAuthErr(j.error || 'Havola eskirgan yoki ishlatilgan');
          }
          await loadData();
        })
        .catch(() => loadData());
    } else {
      loadData();
    }
  }, [loadData]);

  useEffect(() => {
    if (!authenticated || !autoRefresh) return;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadData().catch(() => undefined);
      }
    }, 5000);
    return () => clearInterval(id);
  }, [authenticated, autoRefresh, loadData]);

  async function handleRequestOtp() {
    setAuthBusy(true);
    setAuthErr('');
    setAuthMsg('');
    try {
      const res = await fetch('/api/owner/telegram-activity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request_otp' }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAuthErr(json.error || 'Kod yuborilmadi');
      } else {
        setOtpRequested(true);
        setAuthMsg(json.message || 'Kod Telegram hisobingizga yuborildi.');
      }
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!otpCode.trim()) return;
    setAuthBusy(true);
    setAuthErr('');
    try {
      const res = await fetch('/api/owner/telegram-activity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify_otp', code: otpCode.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAuthErr(json.error || 'Tasdiqlash kodi noto‘g‘ri');
      } else {
        setOtpCode('');
        await loadData();
      }
    } finally {
      setAuthBusy(false);
    }
  }

  async function toggleWebhook(mode: 'webhook' | 'polling') {
    setWebhookBusy(true);
    try {
      const res = await fetch('/api/owner/telegram-activity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_webhook', mode }),
      });
      const json = await res.json();
      if (res.ok && json.webhookInfo !== undefined) {
        setWebhookInfo(json.webhookInfo);
      } else if (json.error) {
        setAuthErr(json.error);
      }
    } finally {
      setWebhookBusy(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/owner/telegram-activity', { method: 'DELETE' });
    setAuthenticated(false);
    setSummary(null);
    setUsers([]);
    setEvents([]);
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Yuklanmoqda...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0F4C81] text-white">
              <Bot className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Bot Shaxsiy Admin Paneli</h1>
              <p className="text-xs text-slate-500">
                Faqat @{botUsername} egasi ({ownerChatMask}) uchun
              </p>
            </div>
          </div>

          <p className="mt-4 rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-xs leading-relaxed text-slate-700">
            Bu bo‘lim boshqa hech bir foydalanuvchiga ko‘rinmaydi. Kirish uchun faqat sizning Telegram
            akkauntingizga (`{ownerChatMask}`) tasdiqlash kodi yuboriladi yoki botdagi{' '}
            <code className="font-semibold">/admin</code> menyusidan 1 martalik havola orqali kiring.
          </p>

          {authErr && (
            <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {authErr}
            </div>
          )}
          {authMsg && (
            <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              {authMsg}
            </div>
          )}

          <button
            type="button"
            disabled={authBusy}
            onClick={handleRequestOtp}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F4C81] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0c3d68] disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            Telegramga tasdiqlash kodi yuborish
          </button>

          <form onSubmit={handleVerifyOtp} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
            <label className="block text-xs font-semibold text-slate-700">
              Telegramga kelgan 6 xonali kod
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <KeyRound className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={otpRequested ? '123456' : 'Kod yuboring yoki kiriting'}
                  className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm tracking-widest text-slate-900 focus:border-[#0F4C81] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={authBusy || otpCode.length < 6}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Kirish
              </button>
            </div>
          </form>

          <div className="mt-5 text-center">
            <Link href="/login" className="text-xs font-medium text-[#0F4C81] hover:underline">
              ← Asosiy saytga qaytish
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F4C81] text-white">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-slate-900">@{botUsername} — Shaxsiy Admin Panel</h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Egasi: {ownerChatId}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Botga kim qachon /start bosgani va har bir harakati real vaqtda saqlanadi
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                className="accent-[#0F4C81]"
              />
              Jonli yangilash (5s)
            </label>
            <button
              type="button"
              onClick={() => loadData()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Yangilash
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Chiqish
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {authErr && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
            {authErr}
          </div>
        )}

        {/* Webhook Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2.5 text-xs">
            <Webhook className="h-4 w-4 text-[#0F4C81]" />
            <span className="font-semibold text-slate-800">Telegram qabul rejimi:</span>
            {webhookInfo?.url ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Webhook faol ({webhookInfo.url})
              </span>
            ) : (
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800">
                Polling rejimi (darhol xabar uchun Railway’da Webhook ni yoqing)
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {!webhookInfo?.url ? (
              <button
                type="button"
                disabled={webhookBusy}
                onClick={() => toggleWebhook('webhook')}
                className="rounded-xl bg-[#0F4C81] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0c3d68] disabled:opacity-50"
              >
                Webhook ni ulash (Real-vaqt)
              </button>
            ) : (
              <button
                type="button"
                disabled={webhookBusy}
                onClick={() => toggleWebhook('polling')}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Polling ga o‘tkazish
              </button>
            )}
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Unikal foydalanuvchilar</span>
              <Users className="h-4 w-4 text-[#0F4C81]" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{summary?.unique_users ?? 0}</div>
            <div className="mt-1 text-xs text-slate-500">Bugun kirganlar: {summary?.today_users ?? 0} ta</div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Jami /start bosishlar</span>
              <Activity className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{summary?.total_starts ?? 0}</div>
            <div className="mt-1 text-xs text-slate-500">
              Sayt havolasidan: {summary?.linked_starts ?? 0} ta
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Jami bot harakatlari</span>
              <Clock className="h-4 w-4 text-blue-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{summary?.total_events ?? 0}</div>
            <div className="mt-1 text-xs text-slate-500">Bugun: {summary?.today_events ?? 0} ta</div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Ruxsatsiz admin urinishi</span>
              <ShieldAlert className="h-4 w-4 text-red-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-red-600">
              {summary?.unauthorized_attempts ?? 0}
            </div>
            <div className="mt-1 text-xs text-slate-500">Boshqalarga panel yopiq</div>
          </div>
        </div>

        {/* Two-column layout: Users + Activity Timeline */}
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Unique Users List */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-1">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Botga kirganlar ({users.length})</h2>
              {filterChatId && (
                <button
                  type="button"
                  onClick={() => setFilterChatId('')}
                  className="text-xs font-semibold text-[#0F4C81] hover:underline"
                >
                  Hammasini ko‘rish
                </button>
              )}
            </div>
            <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
              {users.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  Hozircha boshqa foydalanuvchi botga /start bosmagan.
                </p>
              ) : (
                users.map((u) => {
                  const active = filterChatId === u.chat_id;
                  const fullName = [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || 'Noma’lum';
                  return (
                    <button
                      key={u.chat_id}
                      type="button"
                      onClick={() => setFilterChatId(active ? '' : u.chat_id)}
                      className={`w-full rounded-xl border p-3 text-left transition ${
                        active
                          ? 'border-[#0F4C81] bg-blue-50/70'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-slate-900">{fullName}</span>
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {u.events_count} ta
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                        <span>{u.telegram_username ? `@${u.telegram_username}` : `ID: ${u.chat_id}`}</span>
                        <span>{u.language_code.toUpperCase()}</span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        Oxirgi: {fmtTime(u.last_seen_at)}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          {/* Chronological Action Log */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Kim, qaysi vaqtda va nima qilgani ({events.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="Ism, @username, ID..."
                    className="rounded-xl border border-slate-200 py-1.5 pr-3 pl-8 text-xs text-slate-800 focus:border-[#0F4C81] focus:outline-none"
                  />
                </div>
                <select
                  aria-label="Harakat turi"
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                >
                  <option value="">Barcha harakatlar</option>
                  <option value="START">/start</option>
                  <option value="START_LINK">Saytdan ulanish</option>
                  <option value="LANG_CHANGE">Til almashtirish</option>
                  <option value="ABOUT">Haqida / Yordam</option>
                  <option value="MESSAGE">Xabarlar</option>
                  <option value="UNAUTHORIZED_ADMIN_ATTEMPT">Ruxsatsiz urinish</option>
                </select>
              </div>
            </div>

            <div className="max-h-[540px] overflow-x-auto overflow-y-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-3 py-2 font-semibold">Vaqt (Toshkent)</th>
                    <th className="px-3 py-2 font-semibold">Foydalanuvchi</th>
                    <th className="px-3 py-2 font-semibold">Turi</th>
                    <th className="px-3 py-2 font-semibold">Qilgan harakati / Matn</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {events.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-500">
                        Harakatlar topilmadi.
                      </td>
                    </tr>
                  ) : (
                    events.map((ev) => {
                      const badge = EVENT_BADGE[ev.event_type] || {
                        label: ev.event_type,
                        cls: 'bg-slate-100 text-slate-700 border-slate-200',
                      };
                      const fullName =
                        [ev.first_name, ev.last_name].filter(Boolean).join(' ').trim() || 'Noma’lum';
                      return (
                        <tr key={ev.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">
                            {fmtTime(ev.created_at)}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-900">{fullName}</div>
                            <div className="text-[11px] text-slate-500">
                              {ev.telegram_username ? `@${ev.telegram_username} • ` : ''}
                              <code>{ev.chat_id}</code>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-800">
                              {ev.action_text || '—'}
                            </code>
                            {ev.session_code && (
                              <div className="mt-1 text-[11px] text-slate-500">
                                Sessiya: <code>{ev.session_code}</code>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
