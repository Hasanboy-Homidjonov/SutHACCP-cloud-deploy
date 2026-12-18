'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { PermissionGuard } from '@/components/PermissionGuard';
import { StatusBadge } from '@/components/StatusBadge';
import { TaskAlertComposer } from '@/components/TaskAlertComposer';
import {
  Users,
  UserCheck,
  UserX,
  Factory,
  Cpu,
  WifiOff,
  ArrowRight,
  Clock,
} from 'lucide-react';

interface CompanyOverviewData {
  metrics: {
    totalUsers: number;
    activeUsers: number;
    blockedUsers: number;
    sitesCount: number;
    linesTotal: number;
    linesActive: number;
    devicesTotal: number;
    devicesOnline: number;
    devicesOffline: number;
  };
  recentAdminLogs: Array<{
    id: string;
    actor_name: string;
    actor_role: string;
    action: string;
    entity_type: string;
    reason: string;
    created_at: string;
  }>;
}

function CompanyDashboardContent({ user }: { user: ClientUser }) {
  const [data, setData] = useState<CompanyOverviewData | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    fetch('/api/company/overview', { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: CompanyOverviewData | null) => {
        if (d) setData(d);
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, []);

  if (!data) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div key={n} className="h-28 animate-pulse rounded-2xl border border-gray-200 bg-white" />
        ))}
      </div>
    );
  }

  const { metrics } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900">
            Xush kelibsiz, {user.fullName.split(' ')[0]}!
          </h2>
          <p className="text-sm text-gray-600">
            {user.tenantName} — Xodimlar, rollar, sexlar, liniyalar va IoT qurilmalar boshqaruvi
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <PermissionGuard permission="users.create">
            <Link
              href="/settings"
              className="gradient-bg inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white"
            >
              Xodimlar va sozlamalar
              <ArrowRight className="h-4 w-4" />
            </Link>
          </PermissionGuard>
          <PermissionGuard permission="devices.manage">
            <Link
              href="/iot"
              className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-50"
            >
              IoT qurilmalar
              <ArrowRight className="h-4 w-4" />
            </Link>
          </PermissionGuard>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Jami xodimlar</span>
            <Users className="h-5 w-5 text-[#185FA5]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{metrics.totalUsers} nafar</div>
          <div className="mt-1 text-sm text-gray-600">Korxona shtat tarkibi</div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Faol xodimlar</span>
            <UserCheck className="h-5 w-5 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">{metrics.activeUsers} nafar</div>
          <div className="mt-1 text-sm text-gray-600">Tizimga kirish huquqi faol</div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Bloklangan xodimlar</span>
            <UserX className="h-5 w-5 text-rose-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-700">{metrics.blockedUsers} nafar</div>
          <div className="mt-1 text-sm text-gray-600">Kirish to‘xtatilgan</div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Filiallar va liniyalar</span>
            <Factory className="h-5 w-5 text-[#185FA5]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">
            {metrics.sitesCount} filial • {metrics.linesActive}/{metrics.linesTotal} liniya
          </div>
          <div className="mt-1 text-sm text-gray-600">Ishlab chiqarish tuzilmasi</div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Ulangan IoT qurilmalar</span>
            <Cpu className="h-5 w-5 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">
            {metrics.devicesOnline} / {metrics.devicesTotal} ta
          </div>
          <div className="mt-1 text-sm text-gray-600">Onlayn sensorlar soni</div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Offline qurilmalar</span>
            <WifiOff
              className={`h-5 w-5 ${metrics.devicesOffline > 0 ? 'text-amber-600' : 'text-emerald-600'}`}
            />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-2xl font-bold text-gray-900">{metrics.devicesOffline} ta</span>
            <StatusBadge status={metrics.devicesOffline > 0 ? 'WARNING' : 'ONLINE'} />
          </div>
          <div className="mt-1 text-sm text-gray-600">Aloqa uzilgan sensorlar</div>
        </div>
      </div>

      {/* Task & Alert Composer */}
      <PermissionGuard permission="tasks.assign">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="mb-4">
            <h3 className="text-base font-bold text-gray-900">
              Xodimlarga vazifa va ogohlantirish biriktirish
            </h3>
            <p className="text-xs text-gray-600">
              Hamma xodimlar, alohida rol yoki muayyan xodim uchun tezkor topshiriq va bildirishnoma yuboring.
            </p>
          </div>
          <TaskAlertComposer userRole={user.role} />
        </div>
      </PermissionGuard>

      {/* Recent Administrative Logs */}
      <div className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#185FA5]" />
            <h3 className="text-base font-bold text-gray-900">So‘nggi ma’muriy o‘zgarishlar</h3>
          </div>
          <Link href="/settings" className="text-xs font-semibold text-[#185FA5] hover:underline">
            Boshqaruv bo‘limiga o‘tish →
          </Link>
        </div>
        <div className="mt-3 divide-y divide-gray-100">
          {data.recentAdminLogs.length === 0 ? (
            <p className="py-4 text-sm text-gray-500">Hozircha ma’muriy o‘zgarishlar yo‘q.</p>
          ) : (
            data.recentAdminLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <div>
                  <span className="font-bold text-gray-900">{log.action}</span>
                  <span className="ml-2 text-xs text-gray-600">
                    {log.actor_name} ({log.actor_role}) {log.reason ? `• ${log.reason}` : ''}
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

export default function CompanyDashboardPage() {
  return (
    <AppShell
      title="Korxona Administratori"
      subtitle="Filiallar, xodimlar, rollar va IoT qurilmalarining ma’muriy boshqaruvi"
      roles={['COMPANY_ADMIN']}
    >
      {(user) => <CompanyDashboardContent user={user} />}
    </AppShell>
  );
}
