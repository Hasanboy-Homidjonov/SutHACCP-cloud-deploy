'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { PermissionGuard } from '@/components/PermissionGuard';
import { StatusBadge } from '@/components/StatusBadge';
import { TaskAlertComposer } from '@/components/TaskAlertComposer';
import {
  ShieldCheck,
  AlertOctagon,
  FlaskConical,
  FileCheck2,
  FileSpreadsheet,
  ArrowRight,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';

interface DashboardSummary {
  kpis: {
    activeControlPoints: number;
    ccpCount: number;
    oprpCount: number;
    todayMonitoringTotal: number;
    todayMonitoringNormal: number;
    todayMonitoringCritical: number;
    openDeviations: number;
    criticalOpenDeviations: number;
    totalDevices: number;
    onlineDevices: number;
    overdueTasks: number;
  };
  notifications: Array<{
    id: string;
    severity: string;
    title: string;
    body: string;
    created_at: string;
  }>;
}

interface PlanRow {
  id: string;
  product_name: string;
  version_no: number;
  title: string;
  status: string;
  created_at: string;
}

interface LabRow {
  id: string;
  passed: boolean;
}

function DirectorDashboardContent({ user }: { user: ClientUser }) {
  const [dash, setDash] = useState<DashboardSummary | null>(null);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [labs, setLabs] = useState<LabRow[]>([]);
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const [actionMsg, setActionMsg] = useState('');

  async function loadAll(signal?: AbortSignal) {
    const [d, p, l] = await Promise.all([
      fetch('/api/dashboard', { signal }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/haccp/plans', { signal }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/lab-tests', { signal }).then((r) => (r.ok ? r.json() : null)),
    ]);
    if (d) setDash(d as DashboardSummary);
    if (p && Array.isArray((p as { plans?: PlanRow[] }).plans)) {
      setPlans((p as { plans: PlanRow[] }).plans);
    }
    if (l && Array.isArray((l as { labTests?: LabRow[] }).labTests)) {
      setLabs((l as { labTests: LabRow[] }).labTests);
    }
  }

  useEffect(() => {
    const ac = new AbortController();
    loadAll(ac.signal).catch(() => undefined);
    return () => ac.abort();
  }, []);

  async function handlePlanDecision(planId: string, decision: 'APPROVED' | 'RETURNED') {
    setActionMsg('');
    const reason = rejectReason[planId]?.trim() || '';
    if (decision === 'RETURNED' && !reason) {
      setActionMsg('Qaytarish uchun izoh kiriting');
      return;
    }
    const res = await fetch(`/api/haccp/plans/${planId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, reason }),
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok) {
      setActionMsg(json.error || 'Amalni bajarishda xatolik');
      return;
    }
    setActionMsg(
      decision === 'APPROVED' ? 'HACCP reja hujjati tasdiqlandi.' : 'Hujjat izoh bilan qaytarildi.'
    );
    await loadAll();
  }

  if (!dash) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div key={n} className="h-28 animate-pulse rounded-2xl border border-gray-200 bg-white" />
        ))}
      </div>
    );
  }

  const { kpis } = dash;
  const draftPlans = plans.filter((p) => p.status === 'DRAFT');
  const labPassed = labs.filter((l) => l.passed).length;
  const labFailed = labs.filter((l) => !l.passed).length;
  const safeRate =
    kpis.todayMonitoringTotal > 0
      ? Math.round((kpis.todayMonitoringNormal / kpis.todayMonitoringTotal) * 100)
      : 100;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900">
            Xush kelibsiz, {user.fullName.split(' ')[0]}!
          </h2>
          <p className="text-sm text-gray-600">
            {user.tenantName} — Oziq-ovqat xavfsizligi ko‘rsatkichlari, tasdiqlashlar va hisobotlar
          </p>
        </div>
        <PermissionGuard permission="reports.export">
          <Link
            href="/reports"
            className="gradient-bg inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Hisobotlar (PDF / Excel)
          </Link>
        </PermissionGuard>
      </div>

      {/* Executive KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">HACCP muvofiqlik ko‘rsatkichi</span>
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">{safeRate}%</div>
          <div className="mt-1 text-sm text-gray-600">
            Bugun: {kpis.todayMonitoringNormal}/{kpis.todayMonitoringTotal} me’yorda
          </div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Ochiq og‘ishlar va kritiklar</span>
            <AlertOctagon className="h-5 w-5 text-rose-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{kpis.openDeviations} ta</div>
          <div className="mt-1 text-sm text-gray-600">Kritik: {kpis.criticalOpenDeviations} ta</div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Tasdiqlash kutilayotgan hujjatlar</span>
            <FileCheck2 className="h-5 w-5 text-[#185FA5]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{draftPlans.length} ta</div>
          <div className="mt-1 text-sm text-gray-600">Jami HACCP rejalari: {plans.length} ta</div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Laboratoriya natijalari</span>
            <FlaskConical className="h-5 w-5 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{labs.length} ta tahlil</div>
          <div className="mt-1 text-sm text-gray-600">
            Mos: {labPassed} • Nomos: {labFailed}
          </div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Nazorat nuqtalari (CCP/OPRP)</span>
            <ShieldCheck className="h-5 w-5 text-[#185FA5]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{kpis.activeControlPoints} ta</div>
          <div className="mt-1 text-sm text-gray-600">
            CCP: {kpis.ccpCount} • OPRP: {kpis.oprpCount}
          </div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Bajarilmagan / muddati o‘tgan</span>
            <AlertOctagon className="h-5 w-5 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{kpis.overdueTasks} ta</div>
          <div className="mt-1 text-sm text-gray-600">Online sensorlar: {kpis.onlineDevices}/{kpis.totalDevices}</div>
        </div>
      </div>

      {/* Approvals & Critical Alerts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-gray-900">Tasdiqlash uchun yuborilgan hujjatlar</h3>
            <Link href="/documents" className="text-xs font-semibold text-[#185FA5] hover:underline">
              Hujjatlar →
            </Link>
          </div>
          {actionMsg && <p className="mt-2 text-xs font-semibold text-[#185FA5]">{actionMsg}</p>}
          <div className="mt-3 space-y-3">
            {draftPlans.length === 0 ? (
              <p className="py-4 text-sm text-gray-500">Hozirda tasdiqlanadigan qoralama HACCP reja yo‘q.</p>
            ) : (
              draftPlans.map((plan) => (
                <div key={plan.id} className="rounded-xl border border-gray-200 bg-gray-50 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-gray-900">
                        {plan.title} (v{plan.version_no})
                      </div>
                      <div className="text-xs text-gray-600">{plan.product_name}</div>
                    </div>
                    <StatusBadge status={plan.status} />
                  </div>
                  <PermissionGuard permission="documents.approve">
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={rejectReason[plan.id] || ''}
                        onChange={(e) => setRejectReason((prev) => ({ ...prev, [plan.id]: e.target.value }))}
                        placeholder="Qaytarish sababi (ixtiyoriy)"
                        className="flex-1 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handlePlanDecision(plan.id, 'APPROVED')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Tasdiqlash
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePlanDecision(plan.id, 'RETURNED')}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Qaytarish
                      </button>
                    </div>
                  </PermissionGuard>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-gray-900">Muhim ogohlantirishlar</h3>
            <Link href="/deviations" className="text-xs font-semibold text-[#185FA5] hover:underline">
              Barchasi <ArrowRight className="inline h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="mt-3 space-y-2.5">
            {dash.notifications.slice(0, 5).map((n) => (
              <div key={n.id} className="rounded-xl border border-gray-100 bg-gray-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge status={n.severity} />
                  <span className="text-xs text-gray-500">
                    {new Date(n.created_at).toLocaleString('uz-UZ')}
                  </span>
                </div>
                <div className="mt-1.5 text-sm font-bold text-gray-900">{n.title}</div>
                <p className="text-xs text-gray-600">{n.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <PermissionGuard permission="tasks.assign">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="mb-4">
            <h3 className="text-base font-bold text-gray-900">
              Xodimlarga vazifa va ogohlantirish yuborish
            </h3>
            <p className="text-xs text-gray-600">
              Barcha xodimlar, muayyan bo‘lim/rol yoki alohida xodim uchun ko‘rsatma yoki vazifa biriktiring.
            </p>
          </div>
          <TaskAlertComposer userRole={user.role} />
        </div>
      </PermissionGuard>
    </div>
  );
}

export default function DirectorDashboardPage() {
  return (
    <AppShell
      title="Korxona Rahbari Paneli"
      subtitle="Xavfsizlik KPI, laboratoriya umumiy holati, tasdiqlashlar va hisobotlar"
      roles={['DIRECTOR']}
    >
      {(user) => <DirectorDashboardContent user={user} />}
    </AppShell>
  );
}
