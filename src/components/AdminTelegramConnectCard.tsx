'use client';

import React, { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  ExternalLink,
  Loader2,
  RefreshCw,
  Unlink,
} from 'lucide-react';

interface LinkStatus {
  enabled: boolean;
  botUsername: string;
  linked: boolean;
  telegramUsername: string;
}

export function AdminTelegramConnectCard() {
  const [status, setStatus] = useState<LinkStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionCode, setSessionCode] = useState('');
  const [startUrl, setStartUrl] = useState('');
  const [polling, setPolling] = useState(false);
  const [msg, setMsg] = useState('');

  async function fetchStatus() {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/telegram/link');
      if (res.ok) {
        const data = (await res.json()) as LinkStatus;
        setStatus(data);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchStatus();
  }, []);

  useEffect(() => {
    if (!polling || !sessionCode) return;
    const ac = new AbortController();
    let inFlight = false;
    const timer = setInterval(async () => {
      if (inFlight || document.visibilityState !== 'visible') return;
      inFlight = true;
      try {
        const res = await fetch('/api/admin/telegram/link', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionCode }),
          signal: ac.signal,
        });
        const d = await res.json();
        if (!ac.signal.aborted && d.linked) {
          setPolling(false);
          setSessionCode('');
          setStartUrl('');
          setMsg('Telegram bot muvaffaqiyatli ulandi!');
          await fetchStatus();
        }
      } catch {
        // ignore transient network check error or abort
      } finally {
        inFlight = false;
      }
    }, 3000);

    return () => {
      ac.abort();
      clearInterval(timer);
    };
  }, [polling, sessionCode]);

  async function startLinking() {
    setMsg('');
    const res = await fetch('/api/public/telegram/session', { method: 'POST' });
    const data = await res.json();
    if (res.ok && data.startUrl) {
      setSessionCode(data.sessionCode);
      setStartUrl(data.startUrl);
      setPolling(true);
      window.open(data.startUrl, '_blank', 'noopener,noreferrer');
    }
  }

  async function verifyNow() {
    if (!sessionCode) return;
    const res = await fetch('/api/admin/telegram/link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionCode }),
    });
    const d = await res.json();
    if (d.linked) {
      setPolling(false);
      setSessionCode('');
      setStartUrl('');
      setMsg('Telegram bot muvaffaqiyatli ulandi!');
      await fetchStatus();
    } else {
      setMsg('Hali Telegram botda /start bosilmagan.');
    }
  }

  async function unlinkTelegram() {
    setMsg('');
    await fetch('/api/admin/telegram/link', { method: 'DELETE' });
    setPolling(false);
    setSessionCode('');
    setStartUrl('');
    await fetchStatus();
  }

  if (loading || !status) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500 shadow-sm">
        Telegram holati tekshirilmoqda...
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#0F294A]">
              Administrator Telegram Bildirishnomalari
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Kritik CCP og‘ishlari, offline sensorlar, yangi ro‘yxatdan o‘tish so‘rovlari va
              muhim topshiriqlar haqida tezkor xabarlarni{' '}
              <span className="font-semibold">@{status.botUsername}</span> orqali oling.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {status.linked ? (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Ulangan {status.telegramUsername ? `(@${status.telegramUsername})` : ''}
              </span>
              <button
                type="button"
                onClick={unlinkTelegram}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
              >
                <Unlink className="h-3.5 w-3.5" />
                Uzish
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={startLinking}
              disabled={!status.enabled}
              className="gradient-bg inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white transition hover:opacity-95 disabled:opacity-50"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Botni ulash (@{status.botUsername})
            </button>
          )}
        </div>
      </div>

      {!status.enabled && (
        <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Eslatma: Muhitda <code>TELEGRAM_BOT_TOKEN</code> ulanmagan yoki oflayn rejimda.
        </p>
      )}

      {polling && startUrl && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
          <div className="flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-sky-600" />
            <span>
              Telegram ilovasida <b>/start</b> tugmasini bosing. Tasdiqlangach avtomatik ulanadi.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={startUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 font-semibold text-sky-700 ring-1 ring-sky-200 hover:bg-sky-100"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Qayta ochish
            </a>
            <button
              type="button"
              onClick={verifyNow}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-700 px-2.5 py-1.5 font-semibold text-white hover:bg-sky-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Tekshirish
            </button>
          </div>
        </div>
      )}

      {msg && (
        <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
          {msg}
        </p>
      )}
    </div>
  );
}
