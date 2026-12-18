'use client';

import React, { useEffect, useState } from 'react';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { ArrowDown, CheckCircle2 } from 'lucide-react';
import { hasPermission } from '@/modules/auth/rbac';

interface FlowVersion {
  id: string;
  product_id: string;
  product_name: string;
  version_no: number;
  status: string;
  approved_at: string | null;
}

interface Stage {
  id: string;
  flow_version_id: string;
  stage_order: number;
  stage_code: string;
  name: string;
  inputs: string;
  outputs: string;
  is_ccp_candidate: boolean;
}

function FlowsContent({ user }: { user: ClientUser }) {
  const [flows, setFlows] = useState<FlowVersion[]>([]);
  const [stages, setStages] = useState<Stage[]>([]);
  const [selectedFlowId, setSelectedFlowId] = useState('');
  const [msg, setMsg] = useState('');
  const [confirmFlowId, setConfirmFlowId] = useState('');

  const canApprove = hasPermission(user.role, 'documents.approve');

  async function loadFlows(signal?: AbortSignal) {
    const res = await fetch('/api/production/flows', { signal });
    if (!res.ok) return;
    const d = (await res.json()) as { flows: FlowVersion[]; stages: Stage[] };
    setFlows(d.flows || []);
    setStages(d.stages || []);
    if (d.flows?.length && !selectedFlowId) {
      setSelectedFlowId(d.flows[0].id);
    }
  }

  useEffect(() => {
    const ac = new AbortController();
    loadFlows(ac.signal).catch(() => undefined);
    return () => ac.abort();
  }, []);

  async function approveFlow(flowId: string) {
    setConfirmFlowId('');
    const res = await fetch(`/api/production/flows/${flowId}/approve`, { method: 'POST' });
    if (res.ok) {
      setMsg('Jarayon oqim diagrammasi tasdiqlandi.');
      await loadFlows();
    }
  }

  const activeFlow = flows.find((f) => f.id === selectedFlowId);
  const flowStages = stages.filter((s) => s.flow_version_id === selectedFlowId);

  return (
    <div className="space-y-5">
      {msg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
          {msg}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-bold text-slate-600">Sxema versiyasi:</label>
          <select
            value={selectedFlowId}
            onChange={(e) => setSelectedFlowId(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold"
          >
            {flows.map((f) => (
              <option key={f.id} value={f.id}>
                {f.product_name} — v{f.version_no} ({f.status})
              </option>
            ))}
          </select>
          {activeFlow && <StatusBadge status={activeFlow.status} />}
        </div>

        {activeFlow && activeFlow.status === 'DRAFT' && canApprove && (
          confirmFlowId === activeFlow.id ? (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs">
              <span className="font-semibold text-emerald-900">Diagrammani tasdiqlaysizmi?</span>
              <button
                type="button"
                onClick={() => approveFlow(activeFlow.id)}
                className="rounded bg-emerald-700 px-2.5 py-1 font-bold text-white"
              >
                Ha, tasdiqlash
              </button>
              <button
                type="button"
                onClick={() => setConfirmFlowId('')}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700"
              >
                Yo‘q
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmFlowId(activeFlow.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
            >
              <CheckCircle2 className="h-4 w-4" />
              Joyida tekshirib tasdiqlash
            </button>
          )
        )}
      </div>

      {/* Visual Process Flow Diagram */}
      <div className="mx-auto max-w-2xl space-y-2">
        {flowStages.map((st, idx) => (
          <React.Fragment key={st.id}>
            <div
              className={`rounded-xl border p-4 shadow-xs ${
                st.is_ccp_candidate
                  ? 'border-blue-300 bg-blue-50/70'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#0F3D6E] px-2 py-0.5 font-mono text-xs font-bold text-white">
                    {st.stage_order}. {st.stage_code}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900">{st.name}</h3>
                </div>
                {st.is_ccp_candidate && (
                  <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                    Potensial CCP / OPRP bosqichi
                  </span>
                )}
              </div>
              <div className="mt-2 grid gap-2 text-xs text-slate-600 sm:grid-cols-2">
                <div>
                  <strong>Kirish:</strong> {st.inputs || '—'}
                </div>
                <div>
                  <strong>Chiqish:</strong> {st.outputs || '—'}
                </div>
              </div>
            </div>
            {idx < flowStages.length - 1 && (
              <div className="flex justify-center">
                <ArrowDown className="h-5 w-5 text-slate-400" />
              </div>
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

export default function ProcessFlowsPage() {
  return (
    <AppShell
      title="Texnologik jarayon oqim diagrammalari"
      subtitle="Sutni qabul qilishdan jo‘natishgacha 8 bosqichli versiyalanadigan sxema"
    >
      {(user) => <FlowsContent user={user} />}
    </AppShell>
  );
}
