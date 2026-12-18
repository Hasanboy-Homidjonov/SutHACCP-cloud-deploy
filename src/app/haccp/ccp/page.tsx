'use client';

import React, { useEffect, useState } from 'react';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { CheckCircle2, Plus } from 'lucide-react';
import { hasPermission } from '@/modules/auth/rbac';

interface Plan {
  id: string;
  product_name: string;
  version_no: number;
  title: string;
  status: string;
  approved_by_name: string | null;
  approved_at: string | null;
}

interface ControlPoint {
  id: string;
  plan_version_id: string;
  plan_title: string;
  version_no: number;
  plan_status: string;
  cp_code: string;
  cp_type: string;
  name: string;
  metric: string;
  unit: string;
  critical_min: number | null;
  critical_max: number | null;
  monitoring_method: string;
  monitoring_frequency_min: number;
  preplanned_corrective_action: string;
  validation_evidence: string;
}

function CcpContent({ user }: { user: ClientUser }) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [cps, setCps] = useState<ControlPoint[]>([]);
  const [products, setProducts] = useState<Array<{ id: string; name: string }>>([]);
  const [msg, setMsg] = useState('');
  const [confirmApproveId, setConfirmApproveId] = useState('');

  // New plan draft
  const [newPlanTitle, setNewPlanTitle] = useState('');
  const [newPlanProdId, setNewPlanProdId] = useState('');

  // New CP form
  const [planId, setPlanId] = useState('');
  const [cpCode, setCpCode] = useState('');
  const [cpType, setCpType] = useState<'CCP' | 'OPRP'>('CCP');
  const [name, setName] = useState('');
  const [metric, setMetric] = useState('TEMPERATURE');
  const [unit, setUnit] = useState('°C');
  const [cMin, setCMin] = useState('72');
  const [cMax, setCMax] = useState('78');
  const [method, setMethod] = useState('');
  const [corrective, setCorrective] = useState('');
  const [evidence, setEvidence] = useState('');

  const canWrite = hasPermission(user.role, 'ccp.manage');
  const canApprove = hasPermission(user.role, 'documents.approve');

  async function loadAll(signal?: AbortSignal) {
    const [pRes, cpRes, prRes] = await Promise.all([
      fetch('/api/haccp/plans', { signal }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/haccp/control-points', { signal }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/production/products', { signal }).then((r) => (r.ok ? r.json() : null)),
    ]);
    if (pRes?.plans) {
      setPlans(pRes.plans);
      if (pRes.plans.length && !planId) setPlanId(pRes.plans[0].id);
    }
    if (cpRes?.controlPoints) setCps(cpRes.controlPoints);
    if (prRes?.products) {
      setProducts(prRes.products);
      if (prRes.products.length && !newPlanProdId) setNewPlanProdId(prRes.products[0].id);
    }
  }

  useEffect(() => {
    const ac = new AbortController();
    loadAll(ac.signal).catch(() => undefined);
    return () => ac.abort();
  }, []);

  async function createPlan(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/haccp/plans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: newPlanProdId, title: newPlanTitle }),
    });
    if (res.ok) {
      setNewPlanTitle('');
      setMsg('Yangi HACCP reja versiyasi (Qoralama) yaratildi.');
      await loadAll();
    }
  }

  async function approvePlan(id: string) {
    setConfirmApproveId('');
    const res = await fetch(`/api/haccp/plans/${id}/approve`, { method: 'POST' });
    if (res.ok) {
      setMsg('HACCP rejasi rasman tasdiqlandi. Oldingi versiya arxivda saqlanadi.');
      await loadAll();
    }
  }

  async function createCp(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/haccp/control-points', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        planVersionId: planId,
        cpCode,
        cpType,
        name,
        metric,
        unit,
        criticalMin: cMin ? Number(cMin) : null,
        criticalMax: cMax ? Number(cMax) : null,
        monitoringMethod: method,
        preplannedCorrectiveAction: corrective,
        validationEvidence: evidence,
      }),
    });
    const j = (await res.json()) as { error?: string };
    if (!res.ok) {
      setMsg(j.error || 'Xato');
      return;
    }
    setCpCode('');
    setName('');
    setMethod('');
    setCorrective('');
    setMsg('CCP/OPRP nazorat nuqtasi saqlandi.');
    await loadAll();
  }

  return (
    <div className="space-y-6">
      {msg && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-[#0F3D6E]">
          {msg}
        </div>
      )}

      {/* HACCP Plan Versions */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-bold text-slate-900">HACCP reja versiyalari</h2>
        <div className="mt-3 space-y-2.5">
          {plans.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">{p.title}</span>
                  <span className="rounded bg-white px-2 py-0.5 text-xs font-mono font-bold text-[#0F3D6E]">
                    v{p.version_no}
                  </span>
                  <StatusBadge status={p.status} />
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Mahsulot: {p.product_name}
                  {p.approved_by_name && ` • Tasdiqlagan: ${p.approved_by_name}`}
                </div>
              </div>
              {p.status === 'DRAFT' && canApprove && (
                confirmApproveId === p.id ? (
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs">
                    <span className="font-semibold text-emerald-900">Tasdiqlaysizmi?</span>
                    <button
                      type="button"
                      onClick={() => approvePlan(p.id)}
                      className="rounded bg-emerald-700 px-2 py-0.5 font-bold text-white"
                    >
                      Ha
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmApproveId('')}
                      className="rounded border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-700"
                    >
                      Yo‘q
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmApproveId(p.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Tasdiqlash
                  </button>
                )
              )}
            </div>
          ))}
        </div>

        {canWrite && (
          <form onSubmit={createPlan} className="mt-4 flex flex-wrap gap-3 border-t border-slate-200 pt-4">
            <select
              value={newPlanProdId}
              onChange={(e) => setNewPlanProdId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {products.map((pr) => (
                <option key={pr.id} value={pr.id}>
                  {pr.name}
                </option>
              ))}
            </select>
            <input
              required
              value={newPlanTitle}
              onChange={(e) => setNewPlanTitle(e.target.value)}
              placeholder="Yangi reja versiyasi nomi"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#0F3D6E] px-4 py-2 text-sm font-semibold text-white"
            >
              Yangi versiya yaratish
            </button>
          </form>
        )}
      </div>

      {/* Control Points Registry */}
      <div className="grid gap-4 lg:grid-cols-2">
        {cps.map((cp) => (
          <div key={cp.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="rounded bg-[#0F3D6E] px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                  {cp.cp_code}
                </span>
                <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-bold text-[#0F3D6E]">
                  {cp.cp_type}
                </span>
              </div>
              <StatusBadge status={cp.plan_status} />
            </div>
            <h3 className="mt-2 text-base font-bold text-slate-900">{cp.name}</h3>
            <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50/50 px-3 py-2 text-xs text-slate-800">
              <strong>Kritik limit (validatsiyalangan):</strong>{' '}
              {cp.critical_min !== null ? cp.critical_min : '—'} ..{' '}
              {cp.critical_max !== null ? cp.critical_max : '—'} {cp.unit}
            </div>
            <p className="mt-2 text-xs text-slate-600">
              <strong>Monitoring:</strong> {cp.monitoring_method} (har {cp.monitoring_frequency_min} daq)
            </p>
            <p className="mt-1 text-xs text-slate-600">
              <strong>Tuzatuvchi harakat:</strong> {cp.preplanned_corrective_action}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Reja: {cp.plan_title} (v{cp.version_no}) • Dalil: {cp.validation_evidence || '—'}
            </p>
          </div>
        ))}
      </div>

      {canWrite && (
        <form onSubmit={createCp} className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Plus className="h-4 w-4 text-[#0F3D6E]" />
            Yangi CCP / OPRP nazorat nuqtasi qo‘shish
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <select
              value={planId}
              onChange={(e) => setPlanId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} (v{p.version_no})
                </option>
              ))}
            </select>
            <input
              required
              value={cpCode}
              onChange={(e) => setCpCode(e.target.value)}
              placeholder="Kod (CCP-3)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={cpType}
              onChange={(e) => setCpType(e.target.value as 'CCP' | 'OPRP')}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="CCP">CCP</option>
              <option value="OPRP">OPRP</option>
            </select>
          </div>

          <div className="mt-3 grid items-end gap-3 sm:grid-cols-5">
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 sm:col-span-2">
              <span>Nazorat nuqtasi nomi *</span>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nazorat nuqtasi nomi"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              <span>Parametr</span>
              <select
                value={metric}
                onChange={(e) => {
                  const m = e.target.value;
                  setMetric(m);
                  if (m === 'PH') {
                    setCMin('4.2');
                    setCMax('4.7');
                    setUnit('pH');
                  } else if (m === 'HUMIDITY') {
                    setCMin('40');
                    setCMax('75');
                    setUnit('%');
                  } else if (m === 'PRESSURE') {
                    setCMin('1.0');
                    setCMax('3.5');
                    setUnit('bar');
                  } else if (m === 'TIME') {
                    setCMin('15');
                    setCMax('30');
                    setUnit('soniya');
                  } else {
                    setCMin('72');
                    setCMax('78');
                    setUnit('°C');
                  }
                }}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              >
                <option value="TEMPERATURE">Harorat</option>
                <option value="PH">pH</option>
                <option value="HUMIDITY">Namlik</option>
                <option value="PRESSURE">Bosim</option>
                <option value="TIME">Vaqt</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              <span>Min kritik limit *</span>
              <input
                required
                value={cMin}
                onChange={(e) => setCMin(e.target.value)}
                placeholder="Min limit"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              <span>Max kritik limit *</span>
              <input
                required
                value={cMax}
                onChange={(e) => setCMax(e.target.value)}
                placeholder="Max limit"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </label>
          </div>

          <div className="mt-3 grid items-end gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              <span>O‘lchov birligi *</span>
              <input
                required
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="Birlik (°C, pH)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 sm:col-span-2">
              <span>Monitoring usuli *</span>
              <input
                required
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                placeholder="Monitoring usuli"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </label>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <input
              required
              value={corrective}
              onChange={(e) => setCorrective(e.target.value)}
              placeholder="Oldindan rejalashtirilgan tuzatuvchi harakat *"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              value={evidence}
              onChange={(e) => setEvidence(e.target.value)}
              placeholder="Validatsiya dalili / bayonnoma raqami"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            className="mt-3 rounded-lg bg-[#0F3D6E] px-4 py-2 text-sm font-semibold text-white"
          >
            CCP/OPRP ni saqlash
          </button>
        </form>
      )}
    </div>
  );
}

export default function CcpPage() {
  return (
    <AppShell
      title="CCP / OPRP reyestri va HACCP rejalari"
      subtitle="Nazorat nuqtalari, korxona tasdiqlagan kritik limitlar va reja versiyalari"
    >
      {(user) => <CcpContent user={user} />}
    </AppShell>
  );
}
