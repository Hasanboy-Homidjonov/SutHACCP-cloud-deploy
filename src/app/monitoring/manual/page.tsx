'use client';

import React, { useEffect, useState, useRef } from 'react';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { CheckCircle2, AlertTriangle, Edit3 } from 'lucide-react';
import { hasPermission } from '@/modules/auth/rbac';

interface ControlPointOption {
  id: string;
  cp_code: string;
  name: string;
  metric: string;
  unit: string;
  critical_min: number | null;
  critical_max: number | null;
  plan_status: string;
}

interface MonitoringRow {
  id: string;
  journal_type: string;
  source_type: string;
  metric: string;
  value: number;
  unit: string;
  result_status: string;
  measured_at: string;
  note: string;
  cp_code: string | null;
  batch_code: string | null;
  recorded_by_name: string | null;
  is_superseded: boolean;
  amendment_reason: string;
}

const JOURNALS = [
  { key: 'PASTEURIZATION', label: 'Pasterizatsiya' },
  { key: 'FERMENTATION', label: 'Achitish / fermentatsiya' },
  { key: 'COOLING', label: 'Sovitish' },
  { key: 'STORAGE', label: 'Saqlash (Sovutkich)' },
  { key: 'RECEIVING', label: 'Xom sut qabuli' },
  { key: 'PACKAGING', label: 'Qadoqlash' },
  { key: 'SANITATION', label: 'Sanitariya / CIP' },
] as const;

function ManualMonitoringContent({ user }: { user: ClientUser }) {
  const [cps, setCps] = useState<ControlPointOption[]>([]);
  const [batches, setBatches] = useState<Array<{ id: string; batch_code: string; product_name: string }>>([]);
  const [records, setRecords] = useState<MonitoringRow[]>([]);
  const [nextCursor, setNextCursor] = useState<{ cursorTime: string; cursorId: string } | null>(null);

  // Form state
  const [journalType, setJournalType] = useState<string>('PASTEURIZATION');
  const [cpId, setCpId] = useState<string>('');
  const [batchId, setBatchId] = useState<string>('');
  const [value, setValue] = useState<string>('');
  const [equipStatus, setEquipStatus] = useState<'OK' | 'ISSUE'>('OK');
  const [note, setNote] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const requestIdRef = useRef<string>('');

  // Amend modal state
  const [amendTarget, setAmendTarget] = useState<MonitoringRow | null>(null);
  const [amendVal, setAmendVal] = useState('');
  const [amendReason, setAmendReason] = useState('');

  const canWrite = hasPermission(user.role, 'monitoring.create');
  const canAmend = hasPermission(user.role, 'monitoring.correct');
  const canRequestAmend = hasPermission(user.role, 'monitoring.amend_request') && !canAmend;
  const [reqTarget, setReqTarget] = useState<MonitoringRow | null>(null);
  const [reqVal, setReqVal] = useState('');
  const [reqReason, setReqReason] = useState('');

  async function submitAmendRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!reqTarget || !reqReason.trim()) return;
    const res = await fetch(`/api/monitoring/${reqTarget.id}/amend-request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestedValue: reqVal.trim() ? Number(reqVal) : undefined,
        reason: reqReason.trim(),
      }),
    });
    if (res.ok) {
      setReqTarget(null);
      setReqVal('');
      setReqReason('');
      setFeedback({ type: 'ok', text: 'Tuzatish so‘rovi HACCP menejeriga yuborildi.' });
    } else {
      const json = (await res.json()) as { error?: string };
      setFeedback({ type: 'err', text: json.error || 'So‘rov yuborishda xatolik' });
    }
  }

  async function loadInitial(signal?: AbortSignal) {
    const canReadBatches =
      hasPermission(user.role, 'monitoring.create') ||
      hasPermission(user.role, 'production.view');
    const [cpRes, bRes, mRes] = await Promise.all([
      fetch('/api/haccp/control-points', { signal }).then((r) => (r.ok ? r.json() : null)),
      canReadBatches
        ? fetch('/api/production/batches', { signal }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      fetch('/api/monitoring?limit=25', { signal }).then((r) => (r.ok ? r.json() : null)),
    ]);
    if (cpRes?.controlPoints) {
      const approved = cpRes.controlPoints.filter((c: ControlPointOption) => c.plan_status === 'APPROVED');
      const list = approved.length ? approved : cpRes.controlPoints;
      setCps(list);
      if (list.length && !cpId) setCpId(list[0].id);
    }
    if (bRes?.productionBatches) {
      setBatches(bRes.productionBatches);
      if (bRes.productionBatches.length && !batchId) setBatchId(bRes.productionBatches[0].id);
    }
    if (mRes?.items) {
      setRecords(mRes.items);
      setNextCursor(mRes.nextCursor);
    }
  }

  useEffect(() => {
    const ac = new AbortController();
    loadInitial(ac.signal).catch(() => undefined);
    return () => ac.abort();
  }, []);

  const selectedCp = cps.find((c) => c.id === cpId);

  async function submitEntry(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!value.trim() || !Number.isFinite(Number(value))) {
      setFeedback({ type: 'err', text: 'Iltimos, to‘g‘ri raqamli qiymat kiriting.' });
      return;
    }

    setSubmitting(true);
    if (!requestIdRef.current) {
      requestIdRef.current = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }

    try {
      const combinedNote =
        equipStatus === 'ISSUE'
          ? `[Uskuna: Texnik nosozlik] ${note}`.trim()
          : note;
      const res = await fetch('/api/monitoring', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          journalType,
          lineId: user.activeLineId || undefined,
          controlPointId: cpId || null,
          productionBatchId: batchId || null,
          metric: selectedCp?.metric || 'TEMPERATURE',
          value: Number(value),
          unit: selectedCp?.unit || '°C',
          note: combinedNote,
          clientRequestId: requestIdRef.current,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        resultStatus?: string;
        deviationId?: string | null;
      };
      if (!res.ok) {
        setFeedback({ type: 'err', text: json.error || 'Saqlashda xatolik' });
        return;
      }

      requestIdRef.current = '';
      setValue('');
      setNote('');
      setEquipStatus('OK');
      setFeedback({
        type: json.resultStatus === 'CRITICAL' ? 'err' : 'ok',
        text:
          json.resultStatus === 'CRITICAL'
            ? 'Yozuv saqlandi — KRITIK LIMITDAN OG‘ISH aniqlandi va og‘ish hodisasi ochildi!'
            : 'O‘lchov muvaffaqiyatli saqlandi.',
      });

      const listRes = await fetch('/api/monitoring?limit=25').then((r) => r.json());
      setRecords(listRes.items || []);
      setNextCursor(listRes.nextCursor || null);
    } catch {
      setFeedback({ type: 'err', text: 'Tarmoq xatosi. Qayta urinib ko‘ring.' });
    } finally {
      setSubmitting(false);
    }
  }

  async function loadMore() {
    if (!nextCursor) return;
    const qs = new URLSearchParams({
      limit: '25',
      cursorTime: nextCursor.cursorTime,
      cursorId: nextCursor.cursorId,
    });
    const res = await fetch(`/api/monitoring?${qs.toString()}`).then((r) => r.json());
    setRecords((prev) => [...prev, ...(res.items || [])]);
    setNextCursor(res.nextCursor || null);
  }

  async function submitAmendment(e: React.FormEvent) {
    e.preventDefault();
    if (!amendTarget) return;
    const res = await fetch(`/api/monitoring/${amendTarget.id}/amend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newValue: Number(amendVal), reason: amendReason }),
    });
    if (res.ok) {
      setAmendTarget(null);
      setAmendVal('');
      setAmendReason('');
      await loadInitial();
    }
  }

  return (
    <div className="space-y-6">
      {/* Mobile-first Quick Entry Card (TZ 5.1) */}
      {canWrite && (
        <form
          onSubmit={submitEntry}
          className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <h2 className="text-lg font-bold text-slate-900">Tezkor qo‘lda o‘lchov kiritish</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Mobil va planshet ekrani uchun moslashtirilgan tezkor shakl
          </p>

          {feedback && (
            <div
              className={`mt-4 flex items-center gap-2 rounded-xl border p-3.5 text-sm font-semibold ${
                feedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-300 bg-rose-50 text-rose-900'
              }`}
            >
              {feedback.type === 'ok' ? (
                <CheckCircle2 className="h-5 w-5 shrink-0" />
              ) : (
                <AlertTriangle className="h-5 w-5 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Unified Journal Selector (clean single control, zero clutter) */}
          <div className="mt-4">
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500">
              1. Jarayon / Jurnal
            </label>
            <select
              value={journalType}
              onChange={(e) => setJournalType(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm font-semibold text-slate-800"
            >
              {JOURNALS.map((j) => (
                <option key={j.key} value={j.key}>
                  {j.label}
                </option>
              ))}
            </select>
          </div>

          {/* Control Point & Batch */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
                2. Nazorat nuqtasi (CCP/OPRP)
              </label>
              <select
                value={cpId}
                onChange={(e) => setCpId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm font-medium"
              >
                {cps.map((cp) => (
                  <option key={cp.id} value={cp.id}>
                    {cp.cp_code} — {cp.name} ({cp.critical_min ?? '—'}..{cp.critical_max ?? '—'} {cp.unit})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
                3. Ishlab chiqarish partiyasi
              </label>
              <select
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm font-medium"
              >
                <option value="">Partiya tanlanmagan</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batch_code} — {b.product_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Big Numeric Value Input with +/- Steppers & Live Limit Preview */}
          <div className="mt-4">
            <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
              4. O‘lchov qiymati ({selectedCp?.unit || '°C'}) *
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const defaultBase =
                    selectedCp?.critical_min != null && selectedCp?.critical_max != null
                      ? (selectedCp.critical_min + selectedCp.critical_max) / 2
                      : selectedCp?.critical_min ?? selectedCp?.critical_max ?? 4.0;
                  const base = Number.isFinite(Number(value)) && value.trim() !== '' ? Number(value) : defaultBase;
                  setValue((base - 0.5).toFixed(1));
                }}
                aria-label="Kamaytirish"
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-slate-200 bg-slate-50 text-2xl font-bold text-slate-800 hover:bg-slate-100"
              >
                −
              </button>
              <input
                type="number"
                step="0.01"
                required
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="Masalan: 74.5"
                className="h-14 w-full rounded-xl border-2 border-slate-300 px-4 text-center text-2xl font-bold text-slate-900 focus:border-[#0F3D6E] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const defaultBase =
                    selectedCp?.critical_min != null && selectedCp?.critical_max != null
                      ? (selectedCp.critical_min + selectedCp.critical_max) / 2
                      : selectedCp?.critical_min ?? selectedCp?.critical_max ?? 4.0;
                  const base = Number.isFinite(Number(value)) && value.trim() !== '' ? Number(value) : defaultBase;
                  setValue((base + 0.5).toFixed(1));
                }}
                aria-label="Ko‘paytirish"
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-slate-200 bg-slate-50 text-2xl font-bold text-slate-800 hover:bg-slate-100"
              >
                +
              </button>
              <span className="flex h-14 items-center rounded-xl border border-slate-200 bg-slate-100 px-4 text-lg font-bold text-slate-700">
                {selectedCp?.unit || '°C'}
              </span>
            </div>
            {selectedCp && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-500">
                  Tasdiqlangan limit: {selectedCp.critical_min ?? '—'} .. {selectedCp.critical_max ?? '—'}{' '}
                  {selectedCp.unit}
                </span>
                {value.trim() !== '' && Number.isFinite(Number(value)) && (() => {
                  const num = Number(value);
                  const out =
                    (selectedCp.critical_min != null && num < selectedCp.critical_min) ||
                    (selectedCp.critical_max != null && num > selectedCp.critical_max);
                  return (
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-bold ${
                        out ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {out ? '✕ Limitdan tashqari' : '✓ Me’yorida'}
                    </span>
                  );
                })()}
              </div>
            )}
          </div>

          {/* Equipment Condition Pills */}
          <div className="mt-4">
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500">
              5. Uskuna holati
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setEquipStatus('OK')}
                className={`rounded-xl border px-3 py-2.5 text-xs font-bold ${
                  equipStatus === 'OK'
                    ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                ✓ Me’yorda ishlamoqda
              </button>
              <button
                type="button"
                onClick={() => setEquipStatus('ISSUE')}
                className={`rounded-xl border px-3 py-2.5 text-xs font-bold ${
                  equipStatus === 'ISSUE'
                    ? 'border-rose-400 bg-rose-50 text-rose-900'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                ⚠ Texnik nosozlik
              </button>
            </div>
          </div>

          <div className="mt-4">
            <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
              Izoh (ixtiyoriy)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Tekshiruv bo‘yicha qo‘shimcha izoh"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-5 w-full rounded-xl bg-emerald-600 px-5 py-4 text-base font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
          >
            {submitting ? 'Saqlanmoqda...' : '✓ O‘lchovni saqlash'}
          </button>
        </form>
      )}

      {/* Monitoring History Table with Cursor Pagination & Amendments */}
      <div id="history" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-4 overflow-x-auto">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Monitoring yozuvlari tarixi</h3>
          <span className="text-xs text-slate-500">Kritik yozuvlar o‘chirilmaydi — faqat izohli tuzatiladi</span>
        </div>

        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-2">Vaqt</th>
              <th className="px-3 py-2">Jurnal / CCP</th>
              <th className="px-3 py-2">Partiya</th>
              <th className="px-3 py-2">Qiymat</th>
              <th className="px-3 py-2">Holat</th>
              <th className="px-3 py-2">Mas’ul</th>
              <th className="px-3 py-2">Amal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {records.map((r) => (
              <tr key={r.id} className={r.is_superseded ? 'bg-slate-50/70 opacity-65' : ''}>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  {new Date(r.measured_at).toLocaleString('uz-UZ')}
                </td>
                <td className="px-3 py-2.5">
                  <div className="font-semibold">{r.journal_type}</div>
                  <div className="text-slate-500">{r.cp_code || 'Umumiy'}</div>
                </td>
                <td className="px-3 py-2.5 font-mono">{r.batch_code || '—'}</td>
                <td className="px-3 py-2.5 font-bold">
                  {r.value} {r.unit}
                  {r.amendment_reason && (
                    <div className="text-[11px] font-normal text-blue-700">
                      Tuzatish: {r.amendment_reason}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <StatusBadge status={r.result_status} />
                  {r.is_superseded && (
                    <div className="mt-0.5 text-[10px] font-semibold text-slate-500">Eskirgan (tuzatilgan)</div>
                  )}
                </td>
                <td className="px-3 py-2.5">{r.recorded_by_name || '—'}</td>
                <td className="px-3 py-2.5">
                  {canAmend && !r.is_superseded && (
                    <button
                      type="button"
                      onClick={() => {
                        setAmendTarget(r);
                        setAmendVal(String(r.value));
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold hover:bg-slate-100"
                    >
                      <Edit3 className="h-3 w-3" />
                      Tuzatish
                    </button>
                  )}
                  {canRequestAmend && !r.is_superseded && (
                    <button
                      type="button"
                      onClick={() => {
                        setReqTarget(r);
                        setReqVal(String(r.value));
                      }}
                      className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      <Edit3 className="h-3 w-3" />
                      Tuzatish so‘rovi
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {nextCursor && (
          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={loadMore}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Yana yuklash (Cursor)
            </button>
          </div>
        )}
      </div>

      {/* Amendment Modal */}
      {amendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={submitAmendment}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">
              Monitoring yozuvini izohli tuzatish (#{amendTarget.id})
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Oldingi qiymat ({amendTarget.value} {amendTarget.unit}) audit izida saqlanib qoladi.
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Yangi qiymat ({amendTarget.unit})</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={amendVal}
                  onChange={(e) => setAmendVal(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Tuzatish sababi *</label>
                <input
                  type="text"
                  required
                  value={amendReason}
                  onChange={(e) => setAmendReason(e.target.value)}
                  placeholder="Masalan: Termometr o‘qilishidagi xatolik"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAmendTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#0F3D6E] px-4 py-2 text-xs font-bold text-white"
              >
                Tuzatishni saqlash
              </button>
            </div>
          </form>
        </div>
      )}

      {reqTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={submitAmendRequest} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Tuzatish so‘rovi yuborish (#{reqTarget.id})
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Operator yozuvni bevosita o‘zgartira olmaydi. So‘rov HACCP menejeriga yuboriladi.
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Taklif etilayotgan qiymat ({reqTarget.unit})</label>
                <input
                  type="number"
                  step="0.01"
                  value={reqVal}
                  onChange={(e) => setReqVal(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Sabab *</label>
                <input
                  type="text"
                  required
                  value={reqReason}
                  onChange={(e) => setReqReason(e.target.value)}
                  placeholder="Masalan: Raqam noto‘g‘ri kiritilgan"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReqTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="gradient-bg rounded-lg px-4 py-2 text-xs font-bold text-white"
              >
                So‘rov yuborish
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function ManualMonitoringPage() {
  return (
    <AppShell
      title="Qo‘lda monitoring va tezkor kiritish"
      subtitle="Operator va mas’ul xodimlar uchun elektron nazorat yozuvlari"
    >
      {(user) => <ManualMonitoringContent user={user} />}
    </AppShell>
  );
}
