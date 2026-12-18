'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { PermissionGuard } from '@/components/PermissionGuard';
import { StatusBadge } from '@/components/StatusBadge';
import {
  ClipboardCheck,
  Thermometer,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Clock,
  Check,
  FileText,
} from 'lucide-react';

interface OperatorDashboardData {
  kpis: {
    todayMonitoringTotal: number;
    todayMonitoringNormal: number;
    todayMonitoringCritical: number;
    openDeviations: number;
  };
  devices: Array<{
    device_id: string;
    device_code: string;
    name: string;
    metric: string;
    unit: string;
    last_value: number | null;
    comm_status: string;
  }>;
  notifications: Array<{
    id: string;
    severity: string;
    title: string;
    body: string;
    created_at: string;
  }>;
}

interface TaskRow {
  id: string;
  title: string;
  stage_name: string;
  line_name: string | null;
  status: string;
  due_at: string;
  created_by_name?: string;
}

function OperatorDashboardContent({ user }: { user: ClientUser }) {
  const [dash, setDash] = useState<OperatorDashboardData | null>(null);
  const [tasks, setTasks] = useState<TaskRow[]>([]);

  async function loadAll(signal?: AbortSignal) {
    const [dRes, tRes] = await Promise.all([
      fetch('/api/dashboard', { signal }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/tasks', { signal }).then((r) => (r.ok ? r.json() : null)),
    ]);
    if (dRes) setDash(dRes as OperatorDashboardData);
    if (tRes && Array.isArray((tRes as { tasks?: TaskRow[] }).tasks)) {
      setTasks((tRes as { tasks: TaskRow[] }).tasks);
    }
  }

  useEffect(() => {
    const ac = new AbortController();
    loadAll(ac.signal).catch(() => undefined);
    return () => ac.abort();
  }, []);

  async function handleCompleteTask(taskId: string) {
    await fetch('/api/tasks', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId, note: 'Operator tomonidan bajarildi' }),
    });
    await loadAll();
  }

  if (!dash) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl border border-gray-200 bg-white" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="h-32 animate-pulse rounded-2xl border border-gray-200 bg-white" />
          <div className="h-32 animate-pulse rounded-2xl border border-gray-200 bg-white" />
        </div>
      </div>
    );
  }

  const pendingTasks = tasks.filter((t) => t.status !== 'COMPLETED');
  const completedTasks = tasks.filter((t) => t.status === 'COMPLETED');
  const primaryDevice = dash.devices[0] || null;
  const lineLabel = tasks.find((t) => t.line_name)?.line_name || 'Biriktirilgan ishlab chiqarish liniyasi';

  return (
    <div className="space-y-6">
      {/* Assigned Line Banner */}
      <div className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 to-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-[#185FA5]">
              Mening liniyam va bosqichim
            </div>
            <h2 className="mt-1 text-xl font-bold text-gray-900">
              {lineLabel} {user.assignedStage ? `• ${user.assignedStage}` : ''}
            </h2>
            <p className="mt-0.5 text-sm text-gray-600">
              Operator: {user.fullName} • Bugungi o‘lchovlarim: {dash.kpis.todayMonitoringTotal} ta
            </p>
          </div>
          {primaryDevice && (
            <div className="rounded-xl border border-blue-200 bg-white px-4 py-3 text-right">
              <div className="flex items-center justify-end gap-1.5 text-xs font-semibold text-gray-500">
                <Thermometer className="h-4 w-4 text-[#185FA5]" />
                {primaryDevice.name}
              </div>
              <div className="mt-1 text-2xl font-bold text-[#042C53]">
                {primaryDevice.last_value !== null ? `${primaryDevice.last_value} ${primaryDevice.unit}` : '—'}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Big Mobile-Friendly Action Buttons */}
      <div className="grid gap-3 sm:grid-cols-3">
        <PermissionGuard permission="monitoring.create">
          <Link
            href="/monitoring/manual"
            className="gradient-bg flex min-h-[68px] items-center justify-center gap-2.5 rounded-2xl px-5 py-4 text-base font-bold text-white shadow-sm"
          >
            <Plus className="h-6 w-6" />
            O‘lchov kiritish
          </Link>
        </PermissionGuard>

        <PermissionGuard permission="deviations.report">
          <Link
            href="/deviations"
            className="flex min-h-[68px] items-center justify-center gap-2.5 rounded-2xl border-2 border-amber-300 bg-amber-50 px-5 py-4 text-base font-bold text-amber-900 hover:bg-amber-100"
          >
            <AlertTriangle className="h-6 w-6 text-amber-600" />
            Muammo haqida xabar berish
          </Link>
        </PermissionGuard>

        <Link
          href="/monitoring/manual#history"
          className="flex min-h-[68px] items-center justify-center gap-2.5 rounded-2xl border border-gray-300 bg-white px-5 py-4 text-base font-bold text-gray-800 hover:bg-gray-50"
        >
          <FileText className="h-6 w-6 text-[#185FA5]" />
          Mening yozuvlarim
        </Link>
      </div>

      {/* Operator KPI Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between text-sm font-semibold text-gray-600">
            Bajarilmagan vazifalar
            <Clock className="h-5 w-5 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{pendingTasks.length} ta</div>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between text-sm font-semibold text-gray-600">
            Bajarilgan vazifalar
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">{completedTasks.length} ta</div>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between text-sm font-semibold text-gray-600">
            Bugungi o‘lchovlarim
            <ClipboardCheck className="h-5 w-5 text-[#185FA5]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900">{dash.kpis.todayMonitoringTotal} ta</div>
        </div>
      </div>

      {/* Tasks List & Operator Alerts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div id="tasks" className="scroll-mt-20 rounded-2xl border border-gray-200 bg-white p-5">
          <h3 className="text-base font-bold text-gray-900">Bugungi vazifalarim</h3>
          <div className="mt-3 space-y-3">
            {tasks.length === 0 ? (
              <p className="py-4 text-sm text-gray-500">Hozircha biriktirilgan vazifalar yo‘q.</p>
            ) : (
              tasks.map((task) => (
                <div
                  key={task.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4"
                >
                  <div>
                    <div className="text-sm font-bold text-gray-900">{task.title}</div>
                    <div className="mt-0.5 text-xs text-gray-600">
                      {task.stage_name || 'Ishlab chiqarish'} • Muddat:{' '}
                      {new Date(task.due_at).toLocaleTimeString('uz-UZ', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {task.created_by_name ? ` • Kimdan: ${task.created_by_name}` : ''}
                    </div>
                  </div>
                  {task.status === 'COMPLETED' ? (
                    <StatusBadge status="NORMAL" />
                  ) : (
                    <PermissionGuard permission="tasks.complete">
                      <button
                        type="button"
                        onClick={() => handleCompleteTask(task.id)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white"
                      >
                        <Check className="h-4 w-4" />
                        Vazifani bajarish
                      </button>
                    </PermissionGuard>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <h3 className="text-base font-bold text-gray-900">Menga tegishli ogohlantirishlar</h3>
          <div className="mt-3 space-y-2.5">
            {dash.notifications.length === 0 ? (
              <p className="py-4 text-sm text-gray-500">Ogohlantirishlar yo‘q.</p>
            ) : (
              dash.notifications.slice(0, 4).map((n) => (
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
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function OperatorDashboardPage() {
  return (
    <AppShell
      title="Operator Tezkor Kabineti"
      subtitle="Biriktirilgan liniya, vazifalar va tezkor o‘lchov kiritish"
      roles={['OPERATOR']}
    >
      {(user) => <OperatorDashboardContent user={user} />}
    </AppShell>
  );
}
