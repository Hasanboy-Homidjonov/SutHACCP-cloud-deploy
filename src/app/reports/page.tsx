'use client';

import React, { useEffect, useState } from 'react';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { Download, ShieldCheck, Search, Printer } from 'lucide-react';
import { hasPermission } from '@/modules/auth/rbac';

interface ReportSummary {
  periodDays: number;
  monitoringByJournal: Array<{
    journal_type: string;
    total: number;
    normal_count: number;
    warning_count: number;
    critical_count: number;
  }>;
  deviationsByStatus: Array<{ status: string; severity: string; count: number }>;
  iotStats: Array<{
    device_code: string;
    name: string;
    comm_status: string;
    integration_mode: string;
    readings_count: number;
    critical_count: number;
    buffered_late_count: number;
  }>;
  labStats?: Array<{
    test_type: string;
    total: number;
    passed_count: number;
    failed_count: number;
  }>;
}

interface AuditRow {
  id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  reason: string;
  created_at: string;
}

function ReportsContent({ user }: { user: ClientUser }) {
  const [days, setDays] = useState(30);
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [audits, setAudits] = useState<AuditRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [auditSearch, setAuditSearch] = useState('');

  const canViewReports = hasPermission(user.role, 'reports.view');
  const canExport = hasPermission(user.role, 'reports.export');
  const canAudit = hasPermission(user.role, 'audit.view');
  const isLabOnly = user.role === 'LAB_STAFF';

  useEffect(() => {
    if (!canViewReports) return;
    const ac = new AbortController();
    fetch(`/api/reports/summary?days=${days}`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setSummary(d);
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, [days, canViewReports]);

  // 300ms debounced audit search with AbortController cleanup
  useEffect(() => {
    if (!canAudit) return;
    const ac = new AbortController();
    const timer = setTimeout(() => {
      const qs = new URLSearchParams({ limit: '25' });
      if (auditSearch.trim()) qs.set('q', auditSearch.trim());
      fetch(`/api/audit?${qs.toString()}`, { signal: ac.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.items) {
            setAudits(d.items);
            setNextCursor(d.nextCursor || null);
          }
        })
        .catch(() => undefined);
    }, 300);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [canAudit, auditSearch]);

  async function loadMoreAudits() {
    if (!nextCursor) return;
    const qs = new URLSearchParams({ limit: '25', cursorId: nextCursor });
    if (auditSearch.trim()) qs.set('q', auditSearch.trim());
    const res = await fetch(`/api/audit?${qs.toString()}`).then((r) => r.json());
    setAudits((prev) => [...prev, ...(res.items || [])]);
    setNextCursor(res.nextCursor || null);
  }

  return (
    <div className="space-y-6">
      {canViewReports && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-600">Hisobot davri:</span>
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  days === d ? 'bg-[#0F3D6E] text-white' : 'border border-slate-200 bg-white text-slate-700'
                }`}
              >
                {d} kun
              </button>
            ))}
          </div>

          {canExport && (
            <div className="flex flex-wrap gap-2">
              {!isLabOnly && (
                <>
                  <a
                    href={`/api/reports/export?type=monitoring&days=${days}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D6E] px-3 py-2 text-xs font-bold text-white hover:bg-[#1e5b94]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Monitoring CSV
                  </a>
                  <a
                    href={`/api/reports/export?type=iot&days=${days}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    IoT CSV
                  </a>
                  <a
                    href={`/api/reports/export?type=audit&days=${days}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Audit CSV
                  </a>
                </>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="no-print inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" />
                PDF / Chop etish
              </button>
            </div>
          )}
        </div>
      )}

      {canViewReports && summary && isLabOnly && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 overflow-x-auto">
          <h3 className="mb-3 text-sm font-bold text-slate-900">Laboratoriya sinovlari statistikasi</h3>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2">Sinov turi</th>
                <th className="px-3 py-2">Jami</th>
                <th className="px-3 py-2">Me’yorda (O‘tdi)</th>
                <th className="px-3 py-2">Mos emas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(summary.labStats || []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-4 text-center text-slate-500">
                    Ushbu davrda laboratoriya sinovlari qayd etilmagan.
                  </td>
                </tr>
              ) : (
                (summary.labStats || []).map((row) => (
                  <tr key={row.test_type}>
                    <td className="px-3 py-2 font-semibold">{row.test_type}</td>
                    <td className="px-3 py-2">{row.total}</td>
                    <td className="px-3 py-2 font-bold text-emerald-700">{row.passed_count}</td>
                    <td className="px-3 py-2 font-bold text-rose-700">{row.failed_count}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {canViewReports && summary && !isLabOnly && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4 overflow-x-auto">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Jurnallar bo‘yicha monitoring xulosasi</h3>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Jurnal</th>
                  <th className="px-3 py-2">Jami</th>
                  <th className="px-3 py-2">Me’yorida</th>
                  <th className="px-3 py-2">Kritik</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.monitoringByJournal.map((m) => (
                  <tr key={m.journal_type}>
                    <td className="px-3 py-2 font-semibold">{m.journal_type}</td>
                    <td className="px-3 py-2">{m.total}</td>
                    <td className="px-3 py-2 text-emerald-700 font-bold">{m.normal_count}</td>
                    <td className="px-3 py-2 text-rose-700 font-bold">{m.critical_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 overflow-x-auto">
            <h3 className="mb-3 text-sm font-bold text-slate-900">IoT sensorlar statistikasi</h3>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Sensor</th>
                  <th className="px-3 py-2">O‘lchovlar</th>
                  <th className="px-3 py-2">Kritik</th>
                  <th className="px-3 py-2">Buferdan kech</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.iotStats.map((d) => (
                  <tr key={d.device_code}>
                    <td className="px-3 py-2 font-mono font-bold text-[#0F3D6E]">{d.device_code}</td>
                    <td className="px-3 py-2">{d.readings_count}</td>
                    <td className="px-3 py-2 text-rose-700 font-bold">{d.critical_count}</td>
                    <td className="px-3 py-2">{d.buffered_late_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {canAudit && (
        <div id="audit" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-4 overflow-x-auto">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-[#0F3D6E]" />
              Audit izi (o‘zgarmas harakatlar jurnali)
            </div>
            <div className="no-print relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="search"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Xodim, amal yoki sabab qidirish..."
                className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs focus:border-[#0F3D6E] focus:outline-none"
              />
            </div>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2">Vaqt</th>
                <th className="px-3 py-2">Xodim va rol</th>
                <th className="px-3 py-2">Amal</th>
                <th className="px-3 py-2">Obyekt</th>
                <th className="px-3 py-2">Sabab</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {audits.map((a) => (
                <tr key={a.id}>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {new Date(a.created_at).toLocaleString('uz-UZ')}
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-semibold">{a.actor_name}</div>
                    <div className="text-[11px] text-slate-500">{a.actor_role}</div>
                  </td>
                  <td className="px-3 py-2 font-mono font-semibold text-[#0F3D6E]">{a.action}</td>
                  <td className="px-3 py-2">{a.entity_type}</td>
                  <td className="px-3 py-2 text-slate-600">{a.reason || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {nextCursor && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={loadMoreAudits}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Yana yuklash
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ReportsPage() {
  return (
    <AppShell
      title="Hisobotlar, CSV eksport va audit izi"
      subtitle="Oqimli (chunked) CSV eksport va to‘liq audit tarixi"
      roles={['COMPANY_ADMIN', 'DIRECTOR', 'HACCP_MANAGER', 'LAB_STAFF', 'AUDITOR']}
    >
      {(user) => <ReportsContent user={user} />}
    </AppShell>
  );
}
