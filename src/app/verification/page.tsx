'use client';

import React, { useEffect, useState } from 'react';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { CheckSquare, Plus } from 'lucide-react';
import { hasPermission } from '@/modules/auth/rbac';

interface Verification {
  id: string;
  audit_type: string;
  title: string;
  scheduled_date: string;
  completed_date: string | null;
  findings: string;
  evidence_note: string;
  status: string;
  auditor_name: string;
}

function VerificationContent({ user }: { user: ClientUser }) {
  const [items, setItems] = useState<Verification[]>([]);
  const [auditType, setAuditType] = useState<'INTERNAL_AUDIT' | 'CALIBRATION_CHECK' | 'RECORD_REVIEW' | 'MICRO_VERIFICATION'>('INTERNAL_AUDIT');
  const [title, setTitle] = useState('');
  const [scheduledDate, setScheduledDate] = useState(new Date().toISOString().slice(0, 10));
  const [findings, setFindings] = useState('');

  const canWrite = hasPermission(user.role, 'verification.manage');

  async function loadAll(signal?: AbortSignal) {
    const r = await fetch('/api/verification', { signal });
    if (!r.ok) return;
    const d = (await r.json()) as { verifications: Verification[] };
    setItems(d.verifications || []);
  }

  useEffect(() => {
    const ac = new AbortController();
    loadAll(ac.signal).catch(() => undefined);
    return () => ac.abort();
  }, []);

  async function addItem(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/verification', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ auditType, title, scheduledDate, findings }),
    });
    if (res.ok) {
      setTitle('');
      setFindings('');
      await loadAll();
    }
  }

  async function markComplete(id: string) {
    await fetch('/api/verification', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: 'COMPLETED' }),
    });
    await loadAll();
  }

  return (
    <div className="space-y-5">
      {canWrite && (
        <form onSubmit={addItem} className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Plus className="h-4 w-4 text-[#0F3D6E]" />
            Yangi ichki audit yoki verifikatsiya rejalashtirish
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <select
              value={auditType}
              onChange={(e) => setAuditType(e.target.value as typeof auditType)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="INTERNAL_AUDIT">Ichki audit</option>
              <option value="CALIBRATION_CHECK">Kalibrlash tekshiruvi</option>
              <option value="RECORD_REVIEW">Jurnallar tahlili</option>
              <option value="MICRO_VERIFICATION">Mikrobiologik verifikatsiya</option>
            </select>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Tekshiruv nomi"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
            />
            <input
              type="date"
              required
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="mt-3 flex gap-3">
            <input
              value={findings}
              onChange={(e) => setFindings(e.target.value)}
              placeholder="Topilmalar / izoh"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#0F3D6E] px-4 py-2 text-sm font-semibold text-white"
            >
              Saqlash
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {items.map((v) => (
          <div key={v.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckSquare className="h-4 w-4 text-[#0F3D6E]" />
                <span className="font-bold text-slate-900">{v.title}</span>
              </div>
              <StatusBadge status={v.status} />
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Turi: {v.audit_type} • Sana: {String(v.scheduled_date).slice(0, 10)} • Mas’ul: {v.auditor_name}
            </div>
            {v.findings && <p className="mt-2 text-xs text-slate-700">{v.findings}</p>}
            {canWrite && v.status !== 'COMPLETED' && (
              <button
                type="button"
                onClick={() => markComplete(v.id)}
                className="mt-3 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white"
              >
                Bajarilgan deb belgilash
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function VerificationPage() {
  return (
    <AppShell
      title="Verifikatsiya va ichki audit"
      subtitle="HACCP tizimi samaradorligini davriy tekshirish va dalillar"
    >
      {(user) => <VerificationContent user={user} />}
    </AppShell>
  );
}
