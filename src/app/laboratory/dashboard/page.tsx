'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { PermissionGuard } from '@/components/PermissionGuard';
import { StatusBadge } from '@/components/StatusBadge';
import {
  FlaskConical,
  CheckCircle2,
  XCircle,
  ClipboardList,
  Plus,
  ArrowRight,
  Check,
} from 'lucide-react';

interface LabTestRow {
  id: string;
  sample_code: string;
  test_type: string;
  result_value: string;
  unit: string;
  passed: boolean;
  tested_at: string;
  raw_batch_code: string | null;
  prod_batch_code: string | null;
  tested_by_name: string | null;
}

interface TaskRow {
  id: string;
  title: string;
  stage_name: string;
  status: string;
  due_at: string;
  created_by_name?: string;
}

interface NotifRow {
  id: string;
  severity: string;
  title: string;
  body: string;
  created_at: string;
}

function LaboratoryDashboardContent({ user }: { user: ClientUser }) {
  const [tests, setTests] = useState<LabTestRow[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [notifications, setNotifications] = useState<NotifRow[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  async function loadAll(signal?: AbortSignal) {
    setLoadingData(true);
    try {
      const [lRes, tRes, nRes] = await Promise.all([
        fetch('/api/lab-tests', { signal }).then((r) => (r.ok ? r.json() : null)),
        fetch('/api/tasks', { signal }).then((r) => (r.ok ? r.json() : null)),
        fetch('/api/notifications', { signal }).then((r) => (r.ok ? r.json() : null)),
      ]);
      if (lRes && Array.isArray((lRes as { labTests?: LabTestRow[] }).labTests)) {
        setTests((lRes as { labTests: LabTestRow[] }).labTests);
      }
      if (tRes && Array.isArray((tRes as { tasks?: TaskRow[] }).tasks)) {
        setTasks((tRes as { tasks: TaskRow[] }).tasks);
      }
      if (nRes && Array.isArray((nRes as { notifications?: NotifRow[] }).notifications)) {
        setNotifications((nRes as { notifications: NotifRow[] }).notifications);
      }
    } finally {
      setLoadingData(false);
    }
  }

  useEffect(() => {
    const ac = new AbortController();
    loadAll(ac.signal).catch(() => undefined);
    return () => ac.abort();
  }, []);

  async function completeTask(taskId: string) {
    await fetch('/api/tasks', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId, note: 'Laboratoriya tahlili yakunlandi' }),
    });
    await loadAll();
  }

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const todaySamples = tests.filter((t) => String(t.tested_at).slice(0, 10) === todayPrefix).length;
  const passedCount = tests.filter((t) => t.passed).length;
  const failedCount = tests.filter((t) => !t.passed).length;
  const pendingTasks = tasks.filter((t) => t.status !== 'COMPLETED');

  if (loadingData) {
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900">
            Xush kelibsiz, {user.fullName.split(' ')[0]}!
          </h2>
          <p className="text-sm text-gray-600">
            Laboratoriya namunalari, tahlil natijalari, protokollar va biriktirilgan vazifalar
          </p>
        </div>
        <PermissionGuard permission="laboratory.create">
          <Link
            href="/documents"
            className="gradient-bg inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white"
          >
            <Plus className="h-4 w-4" />
            Yangi namuna va tahlil kiritish
          </Link>
        </PermissionGuard>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Bugungi namunalar</span>
            <FlaskConical className="h-5 w-5 text-[#185FA5]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{todaySamples} ta</div>
          <div className="mt-1 text-xs text-gray-500">Jami qayd etilgan: {tests.length} ta</div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Me’yorga mos</span>
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">{passedCount} ta</div>
          <div className="mt-1 text-xs text-gray-500">Yakunlangan ijobiy tahlillar</div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Me’yorga mos emas</span>
            <XCircle className="h-5 w-5 text-rose-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-700">{failedCount} ta</div>
          <div className="mt-1 text-xs text-gray-500">Qayta tekshiruv / nazorat talab etiladi</div>
        </div>

        <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-600">Kutilayotgan vazifalar</span>
            <ClipboardList className="h-5 w-5 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{pendingTasks.length} ta</div>
          <div className="mt-1 text-xs text-gray-500">Laboratoriya namuna topshiriqlari</div>
        </div>
      </div>

      {/* Tasks & Recent Lab Results */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div id="tasks" className="scroll-mt-20 rounded-2xl border border-gray-200 bg-white p-5">
          <h3 className="text-base font-bold text-gray-900">Mening laboratoriya vazifalarim</h3>
          <div className="mt-3 space-y-2.5">
            {tasks.length === 0 ? (
              <p className="py-4 text-sm text-gray-500">Hozircha tayinlangan vazifalar yo‘q.</p>
            ) : (
              tasks.map((task) => (
                <div key={task.id} className="flex items-center justify-between gap-2 rounded-xl border border-gray-200 bg-gray-50 p-3">
                  <div>
                    <div className="text-sm font-bold text-gray-900">{task.title}</div>
                    <div className="text-xs text-gray-500">
                      {task.stage_name || 'Laboratoriya'}
                      {task.created_by_name ? ` • Kimdan: ${task.created_by_name}` : ''}
                    </div>
                  </div>
                  {task.status === 'COMPLETED' ? (
                    <StatusBadge status="NORMAL" />
                  ) : (
                    <PermissionGuard permission="tasks.complete">
                      <button
                        type="button"
                        onClick={() => completeTask(task.id)}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Bajarildi
                      </button>
                    </PermissionGuard>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-gray-900">So‘nggi tahlil natijalari</h3>
            <Link href="/documents" className="text-xs font-semibold text-[#185FA5] hover:underline">
              Protokollar <ArrowRight className="inline h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="mt-3 space-y-2.5">
            {tests.slice(0, 6).map((row) => (
              <div key={row.id} className="flex items-center justify-between gap-2 rounded-xl border border-gray-100 bg-gray-50 px-3.5 py-2.5 text-sm">
                <div>
                  <div className="font-bold text-gray-900">
                    {row.sample_code} — {row.test_type}
                  </div>
                  <div className="text-xs text-gray-500">
                    Natija: <strong>{row.result_value} {row.unit}</strong> • Partiya:{' '}
                    {row.prod_batch_code || row.raw_batch_code || 'Umumiy'}
                  </div>
                </div>
                <StatusBadge status={row.passed ? 'NORMAL' : 'CRITICAL'} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {notifications.length > 0 && (
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <h3 className="text-base font-bold text-gray-900">Menga tegishli ogohlantirish va ko‘rsatmalar</h3>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {notifications.slice(0, 4).map((n) => (
              <div key={n.id} className="rounded-xl border border-gray-100 bg-gray-50 p-3">
                <div className="flex items-center justify-between">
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
      )}
    </div>
  );
}

export default function LaboratoryDashboardPage() {
  return (
    <AppShell
      title="Laboratoriya Kabineti"
      subtitle="Xom sut va tayyor mahsulot namunalari, tahlil natijalari va protokollar"
      roles={['LAB_STAFF']}
    >
      {(user) => <LaboratoryDashboardContent user={user} />}
    </AppShell>
  );
}
