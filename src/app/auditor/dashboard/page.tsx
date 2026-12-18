'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import {
  FileText,
  ClipboardCheck,
  AlertOctagon,
  CalendarClock,
  ShieldCheck,
  Eye,
} from 'lucide-react';

interface AuditorDashboardData {
  kpis: {
    activeControlPoints: number;
    todayMonitoringTotal: number;
    openDeviations: number;
    criticalOpenDeviations: number;
  };
}

interface AuditLogRow {
  id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  created_at: string;
}

function AuditorDashboardContent({ user }: { user: ClientUser }) {
  const [dash, setDash] = useState<AuditorDashboardData | null>(null);
  const [docCount, setDocCount] = useState(0);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);

  useEffect(() => {
    const ac = new AbortController();
    Promise.all([
      fetch('/api/dashboard', { signal: ac.signal }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/documents', { signal: ac.signal }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/audit?limit=8', { signal: ac.signal }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([d, docs, aud]) => {
        if (d) setDash(d as AuditorDashboardData);
        if (docs && Array.isArray((docs as { documents?: unknown[] }).documents)) {
          setDocCount((docs as { documents: unknown[] }).documents.length);
        }
        if (aud && Array.isArray((aud as { items?: AuditLogRow[] }).items)) {
          setAuditLogs((aud as { items: AuditLogRow[] }).items);
        }
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, []);

  if (!dash) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="h-28 animate-pulse rounded-2xl border border-gray-200 bg-white" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Strict Read-Only & Audit Access Window Banner */}
      <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5 text-[#042C53]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#185FA5]">
              <Eye className="h-4 w-4" />
              Faqat o‘qish rejimi (Read-Only Audit)
            </div>
            <h2 className="mt-1 text-lg font-bold">
              {user.tenantName} — Tekshiruvchi / Auditor kabineti
            </h2>
            <p className="mt-0.5 text-sm">
              Tekshiruv doirasi: {user.auditScope || 'To‘liq HACCP va IoT audit dalillari'}
            </p>
          </div>
          <div className="rounded-xl border border-blue-200 bg-white px-4 py-2.5 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-[#185FA5]">
              <CalendarClock className="h-4 w-4" />
              Audit kirish muddati
            </div>
            <div className="mt-1 font-semibold text-gray-800">
              {user.auditStartsAt ? new Date(user.auditStartsAt).toLocaleDateString('uz-UZ') : 'Ochiq'} —{' '}
              {user.accessExpiresAt ? new Date(user.accessExpiresAt).toLocaleDateString('uz-UZ') : 'Muddatsiz'}
            </div>
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between text-sm font-semibold text-gray-600">
            Tekshirish uchun hujjatlar
            <FileText className="h-5 w-5 text-[#185FA5]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{docCount} ta</div>
          <Link href="/documents" className="mt-2 inline-block text-xs font-semibold text-[#185FA5] hover:underline">
            Hujjatlarni ko‘rish →
          </Link>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between text-sm font-semibold text-gray-600">
            CCP / OPRP nazorat nuqtalari
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{dash.kpis.activeControlPoints} ta</div>
          <Link href="/haccp/ccp" className="mt-2 inline-block text-xs font-semibold text-[#185FA5] hover:underline">
            CCP reyestrini ko‘rish →
          </Link>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between text-sm font-semibold text-gray-600">
            Bugungi monitoring yozuvlari
            <ClipboardCheck className="h-5 w-5 text-[#185FA5]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{dash.kpis.todayMonitoringTotal} ta</div>
          <Link href="/monitoring/manual" className="mt-2 inline-block text-xs font-semibold text-[#185FA5] hover:underline">
            Monitoring tarixi →
          </Link>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between text-sm font-semibold text-gray-600">
            Ochiq og‘ishlar
            <AlertOctagon className="h-5 w-5 text-rose-600" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-2xl font-bold text-gray-900">{dash.kpis.openDeviations} ta</span>
            <StatusBadge status={dash.kpis.openDeviations > 0 ? 'WARNING' : 'NORMAL'} />
          </div>
          <Link href="/deviations" className="mt-2 inline-block text-xs font-semibold text-[#185FA5] hover:underline">
            Og‘ishlar va CAPA →
          </Link>
        </div>
      </div>

      {/* Recent Immutable Audit Logs */}
      <div className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-gray-900">So‘nggi o‘zgarishlar tarixi (O‘zgarmas audit izi)</h3>
          <Link href="/verification" className="text-xs font-semibold text-[#185FA5] hover:underline">
            To‘liq audit dalillari →
          </Link>
        </div>
        <div className="mt-3 divide-y divide-gray-100">
          {auditLogs.length === 0 ? (
            <p className="py-4 text-sm text-gray-500">Audit yozuvlari topilmadi.</p>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <div>
                  <span className="font-bold text-gray-900">{log.action}</span>
                  <span className="ml-2 text-xs text-gray-600">
                    {log.actor_name} ({log.actor_role}) • {log.entity_type}
                  </span>
                </div>
                <span className="text-xs text-gray-500">
                  {new Date(log.created_at).toLocaleString('uz-UZ')}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export default function AuditorDashboardPage() {
  return (
    <AppShell
      title="Auditor / Tekshiruvchi Kabineti"
      subtitle="Faqat o‘qish rejimida hujjatlar, verifikatsiya va o‘zgarishlar tarixi"
      roles={['AUDITOR']}
    >
      {(user) => <AuditorDashboardContent user={user} />}
    </AppShell>
  );
}
