'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { PermissionGuard } from '@/components/PermissionGuard';
import { StatusBadge } from '@/components/StatusBadge';
import { TaskAlertComposer } from '@/components/TaskAlertComposer';
import {
  Building2,
  CheckCircle2,
  Ban,
  Users,
  FileClock,
  Activity,
  ArrowRight,
  Clock,
} from 'lucide-react';

interface PlatformOverviewData {
  metrics: {
    totalTenants: number;
    activeTenants: number;
    blockedTenants: number;
    totalUsers: number;
    activeUsers: number;
    pendingRequests: number;
    rssMb: number;
    heapMb: number;
  };
  recentTenants: Array<{
    id: string;
    name: string;
    stir_code: string;
    region: string;
    status: string;
    email: string;
    created_at: string;
  }>;
  platformLogs: Array<{
    id: string;
    actor_name: string;
    actor_role: string;
    action: string;
    entity_type: string;
    reason: string;
    created_at: string;
  }>;
  growthSeries: Array<{ day: string; count: number }>;
}

function PlatformDashboardContent({ user }: { user: ClientUser }) {
  const [data, setData] = useState<PlatformOverviewData | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    fetch('/api/platform/overview', { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: PlatformOverviewData | null) => {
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
  const maxGrowth = Math.max(1, ...data.growthSeries.map((g) => g.count));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900">
            Xush kelibsiz, {user.fullName.split(' ')[0]}!
          </h2>
          <p className="text-sm text-gray-600">
            Platforma administratori kabineti: korxonalarni ro‘yxatga olish, faollashtirish/bloklash va texnik holat
          </p>
        </div>
        <PermissionGuard permission="platform.tenants.manage">
          <Link
            href="/settings"
            className="gradient-bg inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white shadow-xs"
          >
            Korxonalar va so‘rovlar ({metrics.pendingRequests})
            <ArrowRight className="h-4 w-4" />
          </Link>
        </PermissionGuard>
      </div>

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Jami korxonalar</span>
            <Building2 className="h-5 w-5 text-[#185FA5]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{metrics.totalTenants} ta</div>
          <div className="mt-1 text-sm text-gray-600">Ro‘yxatdan o‘tgan korxonalar</div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Faol korxonalar</span>
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">{metrics.activeTenants} ta</div>
          <div className="mt-1 text-sm text-gray-600">Ishlab chiqarish rejimida</div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Bloklangan korxonalar</span>
            <Ban className="h-5 w-5 text-rose-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-700">{metrics.blockedTenants} ta</div>
          <div className="mt-1 text-sm text-gray-600">Kirish vaqtincha cheklangan</div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Kutilayotgan arizalar</span>
            <FileClock className="h-5 w-5 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{metrics.pendingRequests} ta</div>
          <div className="mt-1 text-sm text-gray-600">Tasdiqlash yoki rad etish kutilmoqda</div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Jami foydalanuvchilar</span>
            <Users className="h-5 w-5 text-[#185FA5]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{metrics.totalUsers} nafar</div>
          <div className="mt-1 text-sm text-gray-600">Faol akkauntlar: {metrics.activeUsers} nafar</div>
        </div>

        <div id="health" className="scroll-mt-20 card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Platforma texnik holati</span>
            <Activity className="h-5 w-5 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-2xl font-bold text-gray-900">Barqaror</span>
            <StatusBadge status="ONLINE" />
          </div>
          <div className="mt-1 text-sm text-gray-600">
            RSS: {metrics.rssMb} MB • Heap: {metrics.heapMb} MB
          </div>
        </div>
      </div>

      {/* Growth Chart & Recent Tenants */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <h3 className="text-base font-bold text-gray-900">Korxonalar o‘sish dinamikasi</h3>
          <p className="mt-1 text-xs text-gray-500">Kunlik qo‘shilgan tenant korxonalar soni</p>
          <div className="mt-4 flex items-end gap-2 h-40">
            {data.growthSeries.length === 0 ? (
              <p className="text-sm text-gray-500">Ma’lumot mavjud emas</p>
            ) : (
              data.growthSeries.map((pt) => (
                <div key={pt.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-xs font-bold text-gray-700">{pt.count}</span>
                  <div
                    className="w-full max-w-[36px] rounded-t-lg bg-[#185FA5]"
                    style={{ height: `${Math.max(12, Math.round((pt.count / maxGrowth) * 85))}%` }}
                  />
                  <span className="text-[10px] text-gray-500">{pt.day.slice(5)}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-gray-900">So‘nggi ro‘yxatdan o‘tgan korxonalar</h3>
            <Link href="/settings" className="text-xs font-semibold text-[#185FA5] hover:underline">
              Barchasini boshqarish →
            </Link>
          </div>
          <div className="mt-3 divide-y divide-gray-100">
            {data.recentTenants.map((tenant) => (
              <div key={tenant.id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <div className="font-bold text-gray-900">{tenant.name}</div>
                  <div className="text-xs text-gray-500">
                    STIR: {tenant.stir_code} • {tenant.region}
                  </div>
                </div>
                <StatusBadge status={tenant.status} />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="mb-4">
          <h3 className="text-base font-bold text-gray-900">
            Korxonalarga platforma ogohlantirishi yuborish
          </h3>
          <p className="text-xs text-gray-500">
            Barcha faol korxonalarga yoki tanlangan korxona administratoriga tezkor xabar yuboring.
          </p>
        </div>
        <TaskAlertComposer userRole={user.role} />
      </div>

      {/* Platform Audit Logs */}
      <div id="logs" className="scroll-mt-20 rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-[#185FA5]" />
          <h3 className="text-base font-bold text-gray-900">Platforma faoliyati tarixi</h3>
        </div>
        <p className="mt-1 text-xs text-gray-500">
          Izolyatsiya qoidasi: korxonalarning ichki HACCP, laboratoriya va partiya yozuvlari ko‘rsatilmaydi.
        </p>
        <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
          {data.platformLogs.map((log) => (
            <div key={log.id} className="rounded-xl border border-gray-100 bg-gray-50 px-3 py-2 text-xs">
              <div className="flex items-center justify-between font-semibold text-gray-800">
                <span>{log.action}</span>
                <span className="text-gray-500">
                  {new Date(log.created_at).toLocaleString('uz-UZ')}
                </span>
              </div>
              <div className="text-gray-600">
                {log.actor_name} ({log.actor_role}) {log.reason ? `• ${log.reason}` : ''}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function PlatformDashboardPage() {
  return (
    <AppShell
      title="Platforma Boshqaruvi"
      subtitle="Korxonalar reyestri, ro‘yxatdan o‘tish so‘rovlari va texnik monitoring"
      roles={['SUPER_ADMIN']}
    >
      {(user) => <PlatformDashboardContent user={user} />}
    </AppShell>
  );
}
