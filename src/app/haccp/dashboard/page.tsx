'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { PermissionGuard } from '@/components/PermissionGuard';
import { TaskAlertComposer } from '@/components/TaskAlertComposer';
import { t } from '@/lib/i18n';
import {
  ShieldCheck,
  AlertOctagon,
  WifiOff,
  ClipboardCheck,
  Wrench,
  Clock,
  ArrowRight,
  Radio,
  Plus,
} from 'lucide-react';
import type { ChartBucketPoint } from '@/modules/iot/service';

const TimeSeriesChart = dynamic(() => import('@/components/charts/TimeSeriesChart'), {
  ssr: false,
  loading: () => (
    <div className="flex h-64 items-center justify-center rounded-2xl border border-gray-200 bg-white text-sm text-gray-600">
      Grafik yuklanmoqda...
    </div>
  ),
});

interface DashboardData {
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
    offlineDevices: number;
    calibrationDueDevices: number;
    overdueTasks: number;
  };
  notifications: Array<{
    id: string;
    severity: string;
    title: string;
    body: string;
    created_at: string;
  }>;
  devices: Array<{
    device_id: string;
    device_code: string;
    name: string;
    metric: string;
    unit: string;
    last_value: number | null;
    last_seen_at: string | null;
    comm_status: string;
    integration_mode: string;
    cp_code: string | null;
  }>;
}

interface TaskRow {
  id: string;
  title: string;
  task_type: string;
  status: string;
  stage_name: string;
  line_name: string | null;
  assigned_user_name: string | null;
  due_at: string;
}

function HaccpDashboardContent({ user }: { user: ClientUser }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [series, setSeries] = useState<{
    buckets: ChartBucketPoint[];
    limits: {
      criticalMin: number | null;
      criticalMax: number | null;
      warningMin: number | null;
      warningMax: number | null;
      unit: string;
    } | null;
  } | null>(null);

  async function loadAll(signal?: AbortSignal) {
    const [dRes, tRes] = await Promise.all([
      fetch('/api/dashboard', { signal }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/tasks', { signal }).then((r) => (r.ok ? r.json() : null)),
    ]);
    if (dRes) {
      setData(dRes as DashboardData);
      if ((dRes as DashboardData).devices.length > 0 && !selectedDeviceId) {
        setSelectedDeviceId((dRes as DashboardData).devices[0].device_id);
      }
    }
    if (tRes && Array.isArray((tRes as { tasks?: TaskRow[] }).tasks)) {
      setTasks((tRes as { tasks: TaskRow[] }).tasks);
    }
  }

  useEffect(() => {
    const ac = new AbortController();
    loadAll(ac.signal).catch(() => undefined);
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedDeviceId) return;
    const ac = new AbortController();
    fetch(`/api/iot/devices/${selectedDeviceId}/series?hours=6&maxPoints=120`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (s) setSeries(s);
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, [selectedDeviceId]);

  if (!data) {
    return (
      <div className="min-h-[60vh] space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-28 animate-pulse rounded-2xl border border-gray-200 bg-white p-5" />
          ))}
        </div>
      </div>
    );
  }

  const { kpis } = data;
  const activeDevice = data.devices.find((d) => d.device_id === selectedDeviceId);
  const firstName = user.fullName.split(' ')[0];
  const topNotifications = data.notifications.slice(0, 3);
  const pendingTasks = tasks.filter((item) => item.status !== 'COMPLETED');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900">
            {t(user.lang, 'welcome')}, {firstName}!
          </h2>
          <p className="text-sm text-gray-600">
            HACCP menejeri ish stoli: nazorat nuqtalari, xavflar, monitoring va CAPA nazorati
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <PermissionGuard permission="haccp.view">
            <Link
              href="/haccp/hazards"
              className="gradient-bg inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:opacity-95"
            >
              <Plus className="h-4 w-4" />
              {t(user.lang, 'newAnalysis')}
            </Link>
          </PermissionGuard>
          <PermissionGuard permission="monitoring.create">
            <Link
              href="/monitoring/manual"
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-50"
            >
              {t(user.lang, 'quickEntry')}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </PermissionGuard>
        </div>
      </div>

      {/* 3-Step Dairy HACCP Journey Banner */}
      <div className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-indigo-50 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-gray-900">
              HACCP va IoT boshqaruvining 3 asosiy bosqichi
            </h2>
            <p className="mt-1 text-sm text-gray-700">
              {user.tenantName} uchun Codex CXC 1-1969 ishchi jarayoni
            </p>
          </div>
          <Link
            href="/guide"
            className="gradient-bg inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-xs"
          >
            Qo‘llanmani ochish
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Link href="/haccp/hazards" className="card-hover rounded-xl border border-blue-100 bg-white p-4">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
              1
            </div>
            <div className="mt-3 text-base font-bold text-gray-900">1. Xavf tahlili va CCP</div>
            <p className="mt-1 text-sm text-gray-600">
              Mahsulot sxemasi, xavflar tahlili va kritik limitlarni tasdiqlang
            </p>
          </Link>

          <Link href="/iot" className="card-hover rounded-xl border border-blue-100 bg-white p-4">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-500 text-sm font-bold text-white">
              2
            </div>
            <div className="mt-3 text-base font-bold text-gray-900">2. IoT va Qo‘lda monitoring</div>
            <p className="mt-1 text-sm text-gray-600">
              Sensor oqimlari va operator o‘lchovlarini real vaqtda kuzating
            </p>
          </Link>

          <Link href="/deviations" className="card-hover rounded-xl border border-blue-100 bg-white p-4">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-700 text-sm font-bold text-white">
              3
            </div>
            <div className="mt-3 text-base font-bold text-gray-900">3. Og‘ishlar va Audit</div>
            <p className="mt-1 text-sm text-gray-600">
              Tuzatuvchi harakatlar, partiya qarorlari va CSV hisobotlar
            </p>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">{t(user.lang, 'activeCcp')}</span>
            <ShieldCheck className="h-5 w-5 text-[#185FA5]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{kpis.activeControlPoints} ta</div>
          <div className="mt-1 text-sm text-gray-600">
            CCP: {kpis.ccpCount} • OPRP: {kpis.oprpCount}
          </div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">{t(user.lang, 'todayMonitoring')}</span>
            <ClipboardCheck className="h-5 w-5 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{kpis.todayMonitoringTotal} ta</div>
          <div className="mt-1 text-sm text-gray-600">
            Me’yorida: {kpis.todayMonitoringNormal} • Kritik: {kpis.todayMonitoringCritical}
          </div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">{t(user.lang, 'openDeviations')}</span>
            <AlertOctagon
              className={`h-5 w-5 ${kpis.openDeviations > 0 ? 'text-rose-600' : 'text-emerald-600'}`}
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-2xl font-bold text-gray-900">{kpis.openDeviations} ta</span>
            <StatusBadge
              status={
                kpis.criticalOpenDeviations > 0
                  ? 'CRITICAL'
                  : kpis.openDeviations > 0
                    ? 'WARNING'
                    : 'NORMAL'
              }
            />
          </div>
          <div className="mt-1 text-sm text-gray-600">
            Kritik ochiq: {kpis.criticalOpenDeviations} ta
          </div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">{t(user.lang, 'offlineSensors')}</span>
            <WifiOff
              className={`h-5 w-5 ${kpis.offlineDevices > 0 ? 'text-amber-600' : 'text-emerald-600'}`}
            />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">
            {kpis.offlineDevices} / {kpis.totalDevices}
          </div>
          <div className="mt-1 text-sm text-gray-600">Online: {kpis.onlineDevices} ta qurilma</div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">{t(user.lang, 'calibrationDue')}</span>
            <Wrench className="h-5 w-5 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{kpis.calibrationDueDevices} ta</div>
          <div className="mt-1 text-sm text-gray-600">14 kun ichida yoki muddati o‘tgan</div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">{t(user.lang, 'overdueTasks')}</span>
            <Clock className="h-5 w-5 text-gray-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">
            {kpis.overdueTasks + pendingTasks.length} ta
          </div>
          <div className="mt-1 text-sm text-gray-600">
            Audit: {kpis.overdueTasks} • Operator/Lab vazifalari: {pendingTasks.length}
          </div>
        </div>
      </div>

      {/* Chart & Alerts */}
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-gray-900">Harorat / pH trendi (so‘nggi 6 soat)</h2>
            <select
              value={selectedDeviceId}
              onChange={(e) => setSelectedDeviceId(e.target.value)}
              className="rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-800"
            >
              {data.devices.map((d) => (
                <option key={d.device_id} value={d.device_id}>
                  {d.device_code} — {d.name}
                </option>
              ))}
            </select>
          </div>

          {activeDevice && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm">
              <Radio className="h-4 w-4 text-[#185FA5]" />
              <span className="font-semibold">{activeDevice.device_code}</span>
              <StatusBadge status={activeDevice.comm_status} />
              <span className="rounded-full bg-gray-100 px-3 py-0.5 text-sm font-medium text-gray-800">
                {activeDevice.integration_mode === 'REAL' ? 'Real uskuna' : 'Demo simulyator'}
              </span>
              <span className="text-gray-700">
                Oxirgi:{' '}
                <strong>
                  {activeDevice.last_value !== null ? `${activeDevice.last_value} ${activeDevice.unit}` : 'Yo‘q'}
                </strong>
              </span>
            </div>
          )}

          <TimeSeriesChart
            buckets={series?.buckets ?? []}
            limits={series?.limits ?? null}
            title={activeDevice ? `${activeDevice.name} (${activeDevice.cp_code || 'Umumiy'})` : undefined}
          />
        </div>

        <div className="space-y-5">
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-gray-900">{t(user.lang, 'recentAlerts')}</h2>
              <Link href="/deviations" className="text-sm font-semibold text-[#185FA5] hover:underline">
                {t(user.lang, 'viewAll')} →
              </Link>
            </div>
            <div className="mt-3 space-y-3">
              {topNotifications.length === 0 ? (
                <p className="text-sm text-gray-600">Hozircha ogohlantirishlar yo‘q.</p>
              ) : (
                topNotifications.map((n) => (
                  <div key={n.id} className="rounded-xl border border-gray-200 bg-gray-50 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge status={n.severity} />
                      <span className="text-xs text-gray-600">
                        {new Date(n.created_at).toLocaleString('uz-UZ', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div className="mt-2 text-sm font-bold text-gray-900">{n.title}</div>
                    <p className="mt-1 line-clamp-2 text-xs text-gray-700">{n.body}</p>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Task & Alert Assignment */}
          <PermissionGuard permission="tasks.assign">
            <div className="rounded-2xl border border-gray-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-gray-900">
                Vazifa va ogohlantirish biriktirish
              </h3>
              <TaskAlertComposer userRole={user.role} compact onSent={() => void loadAll()} />
            </div>
          </PermissionGuard>
        </div>
      </div>
    </div>
  );
}

export default function HaccpDashboardPage() {
  return (
    <AppShell
      title="HACCP Boshqaruv paneli"
      subtitle="Xavf tahlili, CCP/OPRP nazorati, IoT monitoring va tuzatuvchi harakatlar"
      roles={['HACCP_MANAGER']}
    >
      {(user) => <HaccpDashboardContent user={user} />}
    </AppShell>
  );
}
