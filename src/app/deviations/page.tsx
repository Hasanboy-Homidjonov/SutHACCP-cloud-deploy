'use client';

import React, { useEffect, useState } from 'react';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { CheckCircle2, AlertTriangle, Plus } from 'lucide-react';
import { hasPermission } from '@/modules/auth/rbac';

interface Deviation {
  id: string;
  severity: string;
  source_type: string;
  title: string;
  description: string;
  observed_value: number | null;
  limit_text: string;
  status: string;
  product_disposition: string;
  detected_at: string;
  cp_code: string | null;
  batch_code: string | null;
  device_code: string | null;
  closed_by_name: string | null;
}

interface CorrectiveAction {
  id: string;
  deviation_id: string;
  root_cause: string;
  product_impact: string;
  immediate_action: string;
  preventive_action: string;
  responsible_name: string | null;
  verified_by_name: string | null;
}

function DeviationsContent({ user }: { user: ClientUser }) {
  const [deviations, setDeviations] = useState<Deviation[]>([]);
  const [actions, setActions] = useState<CorrectiveAction[]>([]);
  const [activeDevId, setActiveDevId] = useState<string>('');
  const [rootCause, setRootCause] = useState('');
  const [productImpact, setProductImpact] = useState('');
  const [immediateAction, setImmediateAction] = useState('');
  const [disposition, setDisposition] = useState<'HOLD' | 'RELEASED_AFTER_EVAL' | 'REWORK' | 'DISPOSED'>('HOLD');
  const [reportTitle, setReportTitle] = useState('');
  const [reportDesc, setReportDesc] = useState('');
  const [reportSeverity, setReportSeverity] = useState<'WARNING' | 'CRITICAL'>('WARNING');
  const [confirmCloseKey, setConfirmCloseKey] = useState<string>('');
  const [msg, setMsg] = useState('');

  const canReport = hasPermission(user.role, 'deviations.report');
  const canWrite = hasPermission(user.role, 'deviations.manage');
  const canClose = hasPermission(user.role, 'deviations.close');

  async function loadAll(signal?: AbortSignal) {
    const res = await fetch('/api/deviations', { signal });
    if (!res.ok) return;
    const d = (await res.json()) as { deviations: Deviation[]; correctiveActions: CorrectiveAction[] };
    setDeviations(d.deviations || []);
    setActions(d.correctiveActions || []);
  }

  useEffect(() => {
    const ac = new AbortController();
    loadAll(ac.signal).catch(() => undefined);
    return () => ac.abort();
  }, []);

  async function submitCorrective(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDevId) return;
    const res = await fetch(`/api/deviations/${activeDevId}/corrective-action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rootCause,
        productImpact,
        immediateAction,
        productDisposition: disposition,
      }),
    });
    if (res.ok) {
      setActiveDevId('');
      setRootCause('');
      setProductImpact('');
      setImmediateAction('');
      setMsg('Tuzatuvchi harakat qayd etildi. Tasdiqlash kutilmoqda.');
      await loadAll();
    }
  }

  async function closeDeviation(devId: string, finalDisp: 'RELEASED_AFTER_EVAL' | 'HOLD' | 'REWORK' | 'DISPOSED') {
    setConfirmCloseKey('');
    const res = await fetch(`/api/deviations/${devId}/close`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productDisposition: finalDisp,
        verificationNote: 'Vakolatli mas’ul tomonidan tekshirilib tasdiqlandi',
      }),
    });
    if (res.ok) {
      setMsg('Og‘ish hodisasi rasman yopildi.');
      await loadAll();
    }
  }

  async function submitDeviationReport(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    const res = await fetch('/api/deviations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: reportTitle,
        description: reportDesc,
        severity: reportSeverity,
      }),
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok) {
      setMsg(json.error || 'Muammo yuborishda xatolik');
      return;
    }
    setReportTitle('');
    setReportDesc('');
    setMsg('Muammo / og‘ish xabari mas’ullarga yuborildi.');
    await loadAll();
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <span>
          <strong>TZ §9.7 talabi:</strong> Tizim mahsulotni avtomatik ravishda xavfsiz yoki yaroqsiz deb
          tasniflamaydi. Mahsulotni ushlab turish (HOLD), qayta ishlash yoki chiqarish qarori vakolatli
          xodim tomonidan qabul qilinadi.
        </span>
      </div>

      {canReport && (
        <form onSubmit={submitDeviationReport} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Plus className="h-4 w-4 text-[#185FA5]" />
            Muammo yoki og‘ish haqida xabar berish
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={reportTitle}
              onChange={(e) => setReportTitle(e.target.value)}
              placeholder="Muammo qisqa nomi *"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={reportSeverity}
              onChange={(e) => setReportSeverity(e.target.value as 'WARNING' | 'CRITICAL')}
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="WARNING">Ogohlantirish</option>
              <option value="CRITICAL">Kritik holat</option>
            </select>
            <button
              type="submit"
              className="gradient-bg rounded-xl px-4 py-2 text-sm font-bold text-white"
            >
              Xabar yuborish
            </button>
          </div>
          <input
            type="text"
            value={reportDesc}
            onChange={(e) => setReportDesc(e.target.value)}
            placeholder="Batafsil tavsif (liniya, uskuna, kuzatuv)"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </form>
      )}

      {msg && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-[#0F3D6E]">
          {msg}
        </div>
      )}

      <div className="space-y-4">
        {deviations.map((dev) => {
          const devActions = actions.filter((a) => a.deviation_id === dev.id);
          return (
            <div key={dev.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={dev.severity} />
                  <StatusBadge status={dev.status} />
                  <StatusBadge status={dev.product_disposition} />
                </div>
                <span className="text-xs text-slate-500">
                  {new Date(dev.detected_at).toLocaleString('uz-UZ')}
                </span>
              </div>

              <h3 className="mt-2 text-base font-bold text-slate-900">{dev.title}</h3>
              <p className="mt-1 text-sm text-slate-700">{dev.description}</p>
              <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
                {dev.cp_code && <span>Nuqta: {dev.cp_code}</span>}
                {dev.batch_code && <span>Partiya: {dev.batch_code}</span>}
                {dev.device_code && <span>Sensor: {dev.device_code}</span>}
              </div>

              {devActions.length > 0 && (
                <div className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  {devActions.map((a) => (
                    <div key={a.id}>
                      <div>
                        <strong>Sabab:</strong> {a.root_cause}
                      </div>
                      <div>
                        <strong>Mahsulotga ta’siri:</strong> {a.product_impact}
                      </div>
                      <div>
                        <strong>Zudlikdagi chora:</strong> {a.immediate_action}
                      </div>
                      <div className="mt-1 text-slate-500">
                        Bajaruvchi: {a.responsible_name || '—'}
                        {a.verified_by_name && ` • Tasdiqladi: ${a.verified_by_name}`}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                {canWrite && dev.status !== 'CLOSED' && (
                  <button
                    type="button"
                    onClick={() => setActiveDevId(dev.id)}
                    className="rounded-lg border border-[#0F3D6E] px-3 py-1.5 text-xs font-bold text-[#0F3D6E] hover:bg-blue-50"
                  >
                    Tuzatuvchi harakat kiritish
                  </button>
                )}
                {canClose && dev.status !== 'CLOSED' && (
                  <>
                    {confirmCloseKey === `${dev.id}:RELEASED_AFTER_EVAL` ? (
                      <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs">
                        <span className="font-semibold text-emerald-900">Tasdiqlaysizmi?</span>
                        <button
                          type="button"
                          onClick={() => closeDeviation(dev.id, 'RELEASED_AFTER_EVAL')}
                          className="rounded bg-emerald-700 px-2 py-0.5 font-bold text-white"
                        >
                          Ha
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCloseKey('')}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-700"
                        >
                          Yo‘q
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCloseKey(`${dev.id}:RELEASED_AFTER_EVAL`)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Baholab yopish (Chiqarish)
                      </button>
                    )}
                    {confirmCloseKey === `${dev.id}:HOLD` ? (
                      <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs">
                        <span className="font-semibold text-amber-900">HOLD bilan yopilsinmi?</span>
                        <button
                          type="button"
                          onClick={() => closeDeviation(dev.id, 'HOLD')}
                          className="rounded bg-amber-600 px-2 py-0.5 font-bold text-white"
                        >
                          Ha
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCloseKey('')}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-700"
                        >
                          Yo‘q
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCloseKey(`${dev.id}:HOLD`)}
                        className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
                      >
                        HOLD holatida yopish
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Corrective Action Modal */}
      {activeDevId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={submitCorrective} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Tuzatuvchi harakatni qayd etish</h3>
            <div className="mt-4 space-y-3">
              <input
                required
                value={rootCause}
                onChange={(e) => setRootCause(e.target.value)}
                placeholder="Og‘ishning asosiy sababi *"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                value={productImpact}
                onChange={(e) => setProductImpact(e.target.value)}
                placeholder="Partiya / mahsulotga ta’siri *"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                value={immediateAction}
                onChange={(e) => setImmediateAction(e.target.value)}
                placeholder="Ko‘rilgan zudlikdagi chora *"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={disposition}
                onChange={(e) => setDisposition(e.target.value as typeof disposition)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="HOLD">Mahsulotni ushlab turish (HOLD)</option>
                <option value="REWORK">Qayta ishlash (masalan, qayta pasterizatsiya)</option>
                <option value="RELEASED_AFTER_EVAL">Baholashdan so‘ng chiqarish</option>
                <option value="DISPOSED">Utilizatsiya</option>
              </select>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActiveDevId('')}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#0F3D6E] px-4 py-2 text-xs font-bold text-white"
              >
                Saqlash
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function DeviationsPage() {
  return (
    <AppShell
      title="Og‘ishlar va tuzatuvchi harakatlar"
      subtitle="Kritik limit chetlanishlari, sabab tahlili va mahsulot bo‘yicha qarorlar"
    >
      {(user) => <DeviationsContent user={user} />}
    </AppShell>
  );
}
