'use client';

import React, { useEffect, useState } from 'react';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { AlertTriangle, Plus } from 'lucide-react';
import { hasPermission } from '@/modules/auth/rbac';

interface Hazard {
  id: string;
  plan_title: string;
  version_no: number;
  stage_name: string;
  hazard_type: string;
  hazard_description: string;
  cause: string;
  likelihood: number;
  severity: number;
  risk_score: number;
  existing_controls: string;
  classification: string;
  decision_q1: string;
  decision_q2: string;
  decision_q3: string;
  decision_q4: string;
  justification: string;
  responsible_name: string;
}

interface Plan {
  id: string;
  title: string;
  version_no: number;
  status: string;
}

function HazardsContent({ user }: { user: ClientUser }) {
  const [hazards, setHazards] = useState<Hazard[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [planVersionId, setPlanVersionId] = useState('');
  const [stageName, setStageName] = useState('Pasterizatsiya');
  const [hazardType, setHazardType] = useState<'BIOLOGICAL' | 'CHEMICAL' | 'PHYSICAL'>('BIOLOGICAL');
  const [hazardDescription, setHazardDescription] = useState('');
  const [cause, setCause] = useState('');
  const [likelihood, setLikelihood] = useState(3);
  const [severity, setSeverity] = useState(4);
  const [existingControls, setExistingControls] = useState('');
  const [classification, setClassification] = useState<'CCP' | 'OPRP' | 'PRP' | 'NONE'>('CCP');
  const [justification, setJustification] = useState('');
  const [msg, setMsg] = useState('');

  const canWrite = hasPermission(user.role, 'haccp.create');

  async function loadAll(signal?: AbortSignal) {
    const [hRes, pRes] = await Promise.all([
      fetch('/api/haccp/hazards', { signal }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/haccp/plans', { signal }).then((r) => (r.ok ? r.json() : null)),
    ]);
    if (hRes?.hazards) setHazards(hRes.hazards);
    if (pRes?.plans) {
      setPlans(pRes.plans);
      if (pRes.plans.length && !planVersionId) setPlanVersionId(pRes.plans[0].id);
    }
  }

  useEffect(() => {
    const ac = new AbortController();
    loadAll(ac.signal).catch(() => undefined);
    return () => ac.abort();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    const res = await fetch('/api/haccp/hazards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        planVersionId,
        stageName,
        hazardType,
        hazardDescription,
        cause,
        likelihood,
        severity,
        existingControls,
        classification,
        justification,
      }),
    });
    const j = (await res.json()) as { error?: string };
    if (!res.ok) {
      setMsg(j.error || 'Xato');
      return;
    }
    setHazardDescription('');
    setCause('');
    setExistingControls('');
    setJustification('');
    setMsg('Xavf tahlili yozuvi saqlandi.');
    await loadAll();
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <span>
          <strong>TZ §8.4 talabi:</strong> Risk balli (Ehtimollik × Oqibat) faqat ustuvorlashtirish
          yordamchisidir. CCP yoki OPRP tasnifi HACCP jamoasining hujjatlashtirilgan ilmiy-texnik
          asoslantirishi bilan belgilanadi.
        </span>
      </div>

      {msg && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-[#0F3D6E]">
          {msg}
        </div>
      )}

      {canWrite && (
        <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Plus className="h-4 w-4 text-[#0F3D6E]" />
            Yangi xavf tahlili yozuvi
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <select
              value={planVersionId}
              onChange={(e) => setPlanVersionId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} (v{p.version_no} - {p.status})
                </option>
              ))}
            </select>
            <input
              required
              value={stageName}
              onChange={(e) => setStageName(e.target.value)}
              placeholder="Jarayon bosqichi"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={hazardType}
              onChange={(e) => setHazardType(e.target.value as typeof hazardType)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="BIOLOGICAL">Biologik (B)</option>
              <option value="CHEMICAL">Kimyoviy (K)</option>
              <option value="PHYSICAL">Fizik (F)</option>
            </select>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <input
              required
              value={hazardDescription}
              onChange={(e) => setHazardDescription(e.target.value)}
              placeholder="Xavfning aniq tavsifi (masalan: Salmonella tirik qolishi)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              value={cause}
              onChange={(e) => setCause(e.target.value)}
              placeholder="Kelib chiqish sababi"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500">Ehtimollik (1–5)</label>
              <input
                type="number"
                min={1}
                max={5}
                value={likelihood}
                onChange={(e) => setLikelihood(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500">Oqibat (1–5)</label>
              <input
                type="number"
                min={1}
                max={5}
                value={severity}
                onChange={(e) => setSeverity(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500">Yordamchi ball</label>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-[#0F3D6E]">
                {likelihood * severity} / 25
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500">Tasnif</label>
              <select
                value={classification}
                onChange={(e) => setClassification(e.target.value as typeof classification)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="CCP">CCP</option>
                <option value="OPRP">OPRP</option>
                <option value="PRP">PRP</option>
                <option value="NONE">Nazorat talab etilmaydi</option>
              </select>
            </div>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <input
              required
              value={existingControls}
              onChange={(e) => setExistingControls(e.target.value)}
              placeholder="Mavjud nazorat choralari"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
              placeholder="CCP/OPRP tasniflash ilmiy asoslantirishi *"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            className="mt-3 rounded-lg bg-[#0F3D6E] px-4 py-2 text-sm font-semibold text-white"
          >
            Xavf tahliliga qo‘shish
          </button>
        </form>
      )}

      {/* Hazard Analysis Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-2">Bosqich</th>
              <th className="px-3 py-2">Turi</th>
              <th className="px-3 py-2">Xavf va sababi</th>
              <th className="px-3 py-2">L×S</th>
              <th className="px-3 py-2">Nazorat chorasi</th>
              <th className="px-3 py-2">Tasnif va asoslantirish</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {hazards.map((h) => (
              <tr key={h.id}>
                <td className="px-3 py-2.5 font-semibold text-slate-900">
                  {h.stage_name}
                  <div className="text-[11px] text-slate-400">Reja v{h.version_no}</div>
                </td>
                <td className="px-3 py-2.5">
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold">{h.hazard_type}</span>
                </td>
                <td className="px-3 py-2.5">
                  <div className="font-medium text-slate-900">{h.hazard_description}</div>
                  <div className="text-slate-500">Sabab: {h.cause}</div>
                </td>
                <td className="px-3 py-2.5 font-bold">
                  {h.likelihood}×{h.severity} = {h.risk_score}
                </td>
                <td className="px-3 py-2.5 text-slate-700">{h.existing_controls}</td>
                <td className="px-3 py-2.5">
                  <span className="rounded bg-blue-100 px-2 py-0.5 font-bold text-[#0F3D6E]">
                    {h.classification}
                  </span>
                  <div className="mt-1 text-slate-600">{h.justification}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function HazardsPage() {
  return (
    <AppShell
      title="Xavflar tahlili jadvali"
      subtitle="Biologik, kimyoviy va fizik xavflarni baholash va asoslantirish"
    >
      {(user) => <HazardsContent user={user} />}
    </AppShell>
  );
}
