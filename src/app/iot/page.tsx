'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { hasPermission } from '@/modules/auth/rbac';
import { Radio, Plus, Wrench, RefreshCw, Activity, Download } from 'lucide-react';
import type { ChartBucketPoint } from '@/modules/iot/service';

const TimeSeriesChart = dynamic(() => import('@/components/charts/TimeSeriesChart'), {
  ssr: false,
  loading: () => (
    <div className="flex h-64 items-center justify-center rounded-xl border border-slate-200 bg-white text-sm text-slate-500">
      IoT grafik yuklanmoqda...
    </div>
  ),
});

interface Device {
  id: string;
  device_code: string;
  name: string;
  device_type: string;
  model: string;
  serial_number: string;
  metric: string;
  unit: string;
  location_name: string;
  integration_mode: 'REAL' | 'DEMO_SIMULATOR';
  last_calibrated_at: string | null;
  next_calibration_due_at: string | null;
  last_seen_at: string | null;
  last_value: number | null;
  comm_status: string;
  cp_code: string | null;
  calibration_overdue: boolean;
}

interface ReadingRow {
  id: string;
  message_id: string;
  value: number;
  unit: string;
  status: string;
  measured_at: string;
  received_at: string;
  is_buffered_late: boolean;
}

function IotContent({ user }: { user: ClientUser }) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [hours, setHours] = useState<number>(6);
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
  const [readings, setReadings] = useState<ReadingRow[]>([]);
  const [liveCount, setLiveCount] = useState(0);
  const [msg, setMsg] = useState('');
  const [simBusy, setSimBusy] = useState(false);
  const [lastSimMsg, setLastSimMsg] = useState<{
    deviceId: string;
    messageId: string;
    value: number;
    timestamp: string;
  } | null>(null);

  // Add device form
  const [dCode, setDCode] = useState('');
  const [dName, setDName] = useState('');
  const [dMetric, setDMetric] = useState<'TEMPERATURE' | 'PH' | 'HUMIDITY'>('TEMPERATURE');
  const [dUnit, setDUnit] = useState('°C');
  const [dMode, setDMode] = useState<'REAL' | 'DEMO_SIMULATOR'>('REAL');

  const canManage = hasPermission(user.role, 'devices.manage');
  const canSimulate = user.role === 'HACCP_MANAGER';
  const canExport = hasPermission(user.role, 'reports.export');
  const selectedIdRef = React.useRef(selectedId);
  selectedIdRef.current = selectedId;

  async function loadDevices(signal?: AbortSignal) {
    const res = await fetch('/api/iot/devices', { signal });
    if (!res.ok) return;
    const d = (await res.json()) as { devices: Device[] };
    setDevices(d.devices || []);
    if (d.devices?.length && !selectedIdRef.current) {
      setSelectedId(d.devices[0].id);
    }
  }

  useEffect(() => {
    const ac = new AbortController();
    loadDevices(ac.signal).catch(() => undefined);
    return () => ac.abort();
  }, []);

  // Debounced series + readings loader with AbortController (Prompt §2)
  useEffect(() => {
    if (!selectedId) return;
    const ac = new AbortController();
    const timer = setTimeout(() => {
      Promise.all([
        fetch(`/api/iot/devices/${selectedId}/series?hours=${hours}&maxPoints=160`, {
          signal: ac.signal,
        }).then((r) => (r.ok ? r.json() : null)),
        fetch(`/api/iot/devices/${selectedId}/readings?limit=20`, {
          signal: ac.signal,
        }).then((r) => (r.ok ? r.json() : null)),
      ])
        .then(([s, rd]) => {
          if (s) setSeries(s);
          if (rd?.items) setReadings(rd.items);
        })
        .catch(() => undefined);
    }, 350);

    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [selectedId, hours, liveCount]);

  // Single tenant-wide Live SSE Subscription without reconnecting per device click
  useEffect(() => {
    const es = new EventSource('/api/iot/stream');
    let lastRefreshAt = 0;
    es.addEventListener('reading', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as {
          deviceId: string;
          value: number;
          measuredAt: string;
        };
        setDevices((prev) =>
          prev.map((d) =>
            d.id === parsed.deviceId
              ? { ...d, last_value: parsed.value, last_seen_at: parsed.measuredAt, comm_status: 'ONLINE' }
              : d
          )
        );
        if (parsed.deviceId === selectedIdRef.current && Date.now() - lastRefreshAt > 1500) {
          lastRefreshAt = Date.now();
          setLiveCount((c) => c + 1);
        }
      } catch {
        // Ignore malformed event
      }
    });
    return () => {
      es.close();
    };
  }, []);

  async function addDevice(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/iot/devices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceCode: dCode,
        name: dName,
        metric: dMetric,
        unit: dUnit,
        integrationMode: dMode,
      }),
    });
    const j = (await res.json()) as { error?: string; deviceToken?: string };
    if (!res.ok) {
      setMsg(j.error || 'Qurilma qo‘shishda xato');
      return;
    }
    setDCode('');
    setDName('');
    setMsg(`Qurilma ro‘yxatga olindi. API Token: ${j.deviceToken}`);
    await loadDevices();
  }

  async function markCalibrated(deviceId: string) {
    const nextDue = new Date(Date.now() + 180 * 86400_000).toISOString();
    const res = await fetch(`/api/iot/devices/${deviceId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lastCalibratedAt: new Date().toISOString(),
        nextCalibrationDueAt: nextDue,
      }),
    });
    if (res.ok) {
      setMsg('Sensor kalibrlash sanasi yangilandi (+180 kun).');
      await loadDevices();
    }
  }

  async function sendSimulatedTelemetry(kind: 'normal' | 'critical' | 'duplicate') {
    if (!activeDevice || simBusy) return;
    setSimBusy(true);
    try {
      let messageId = `SIM-${activeDevice.device_code}-${Date.now()}`;
      let timestamp = new Date().toISOString();
      let value: number;

      if (kind === 'duplicate' && lastSimMsg && lastSimMsg.deviceId === activeDevice.id) {
        messageId = lastSimMsg.messageId;
        timestamp = lastSimMsg.timestamp;
        value = lastSimMsg.value;
      } else if (kind === 'normal') {
        const min = series?.limits?.criticalMin;
        const max = series?.limits?.criticalMax;
        if (min != null && max != null) value = Number(((min + max) / 2).toFixed(2));
        else if (min != null) value = Number((min + 2).toFixed(2));
        else if (max != null) value = Number((max - 1.5).toFixed(2));
        else value = activeDevice.metric === 'PH' ? 4.3 : activeDevice.metric === 'HUMIDITY' ? 62 : 74.5;
      } else {
        const min = series?.limits?.criticalMin;
        const max = series?.limits?.criticalMax;
        if (min != null) value = Number((min - 3.5).toFixed(2));
        else if (max != null) value = Number((max + 3.5).toFixed(2));
        else value = activeDevice.metric === 'PH' ? 5.8 : activeDevice.metric === 'HUMIDITY' ? 92 : 67.4;
      }

      const res = await fetch('/api/v1/iot/telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device_id: activeDevice.id,
          device_code: activeDevice.device_code,
          message_id: messageId,
          timestamp,
          value,
        }),
      });
      const j = (await res.json()) as {
        accepted?: number;
        deduplicated?: number;
        deviationsCreated?: number;
        error?: string;
      };
      if (!res.ok) {
        setMsg(j.error || 'Simulyator yuborishda xato');
        return;
      }
      if (kind !== 'duplicate') {
        setLastSimMsg({ deviceId: activeDevice.id, messageId, value, timestamp });
      }
      setMsg(
        kind === 'duplicate'
          ? `Idempotency tekshiruvi (${messageId}): qabul qilindi=${j.accepted ?? 0}, dublikat bloklandi=${j.deduplicated ?? 0}.`
          : `Simulyator (${activeDevice.device_code} = ${value} ${activeDevice.unit}): qabul qilindi=${j.accepted ?? 0}, ochilgan og‘ishlar=${j.deviationsCreated ?? 0}.`
      );
      await loadDevices();
      setLiveCount((c) => c + 1);
    } finally {
      setSimBusy(false);
    }
  }

  const activeDevice = devices.find((d) => d.id === selectedId);

  return (
    <div className="space-y-6">
      {msg && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-medium text-[#0F3D6E]">
          {msg}
        </div>
      )}

      {/* Devices Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {devices.map((d) => {
          const isSelected = d.id === selectedId;
          return (
            <div
              key={d.id}
              onClick={() => setSelectedId(d.id)}
              className={`cursor-pointer rounded-xl border p-4 shadow-xs transition ${
                isSelected ? 'border-[#0F3D6E] bg-blue-50/40 ring-1 ring-[#0F3D6E]' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[#0F3D6E]">
                  <Radio className="h-3.5 w-3.5" />
                  {d.device_code}
                </span>
                <StatusBadge status={d.comm_status} />
              </div>

              <div className="mt-2 text-sm font-bold text-slate-900">{d.name}</div>
              <div className="mt-0.5 text-xs text-slate-500">
                {d.model} • {d.location_name}
              </div>

              <div className="mt-3 flex items-baseline justify-between">
                <div className="text-2xl font-bold text-slate-900">
                  {d.last_value !== null ? `${d.last_value} ${d.unit}` : '—'}
                </div>
                <span
                  className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                    d.integration_mode === 'REAL'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {d.integration_mode === 'REAL' ? 'REAL USKUNA' : 'DEMO SIMULYATOR'}
                </span>
              </div>

              <div className="mt-2 text-[11px] text-slate-500">
                Oxirgi o‘lchov: {d.last_seen_at ? new Date(d.last_seen_at).toLocaleString('uz-UZ') : 'Yo‘q'}
              </div>

              {d.calibration_overdue && (
                <div className="mt-2 flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-800">
                  <span>Kalibrlash muddati o‘tgan!</span>
                  {canSimulate && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        markCalibrated(d.id);
                      }}
                      className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-rose-900 shadow-xs"
                    >
                      <Wrench className="h-3 w-3" />
                      Kalibrlash
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Live Chart & Range Controls */}
      {activeDevice && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-bold text-slate-900">
              {activeDevice.device_code} — Vaqt qatori va limit chiziqlari
            </div>
            <div className="flex items-center gap-2">
              {[1, 6, 24, 168].map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setHours(h)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    hours === h
                      ? 'bg-[#0F3D6E] text-white'
                      : 'border border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {h === 168 ? '7 kun' : `${h} soat`}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setLiveCount((c) => c + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Yangilash
              </button>
              {canExport && (
                <a
                  href="/api/reports/export?type=iot&days=30"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV eksport
                </a>
              )}
            </div>
          </div>

          {canSimulate && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <Activity className="h-4 w-4 text-[#0F3D6E]" />
                IoT Sensor Simulyatori (<span className="font-mono">{activeDevice.device_code}</span>):
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={simBusy}
                  onClick={() => void sendSimulatedTelemetry('normal')}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  ✓ Me’yoriy qiymat yuborish
                </button>
                <button
                  type="button"
                  disabled={simBusy}
                  onClick={() => void sendSimulatedTelemetry('critical')}
                  className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  ✕ Kritik og‘ish yuborish
                </button>
                <button
                  type="button"
                  disabled={simBusy || !lastSimMsg || lastSimMsg.deviceId !== activeDevice.id}
                  onClick={() => void sendSimulatedTelemetry('duplicate')}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  Dublikat paket testi
                </button>
              </div>
            </div>
          )}

          <TimeSeriesChart buckets={series?.buckets ?? []} limits={series?.limits ?? null} />

          {/* Recent Raw Readings Table */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 overflow-x-auto">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
              Xom IoT o‘lchovlar (O‘lchov vaqti va server qabul vaqti)
            </h3>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">O‘lchov vaqti</th>
                  <th className="px-3 py-2">Server qabul vaqti</th>
                  <th className="px-3 py-2">Qiymat</th>
                  <th className="px-3 py-2">Holat</th>
                  <th className="px-3 py-2">Xabar ID / Bufer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {readings.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2">{new Date(r.measured_at).toLocaleString('uz-UZ')}</td>
                    <td className="px-3 py-2">{new Date(r.received_at).toLocaleString('uz-UZ')}</td>
                    <td className="px-3 py-2 font-bold">
                      {r.value} {r.unit}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                      {r.message_id}
                      {r.is_buffered_late && (
                        <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 font-sans font-semibold text-amber-900">
                          Buferdan sinxronlangan
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Register New Sensor */}
      {canManage && (
        <form onSubmit={addDevice} className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Plus className="h-4 w-4 text-[#0F3D6E]" />
            Yangi IoT sensor qo‘shish
          </div>
          <div className="grid gap-3 sm:grid-cols-5">
            <input
              required
              value={dCode}
              onChange={(e) => setDCode(e.target.value)}
              placeholder="Kod (IOT-04)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              value={dName}
              onChange={(e) => setDName(e.target.value)}
              placeholder="Sensor nomi"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
            />
            <select
              value={dMetric}
              onChange={(e) => {
                const m = e.target.value as typeof dMetric;
                setDMetric(m);
                setDUnit(m === 'TEMPERATURE' ? '°C' : m === 'PH' ? 'pH' : '%');
              }}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="TEMPERATURE">Harorat</option>
              <option value="PH">pH</option>
              <option value="HUMIDITY">Namlik</option>
            </select>
            <select
              value={dMode}
              onChange={(e) => setDMode(e.target.value as typeof dMode)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="REAL">Real uskuna</option>
              <option value="DEMO_SIMULATOR">Demo simulyator</option>
            </select>
          </div>
          <button
            type="submit"
            className="mt-3 rounded-lg bg-[#0F3D6E] px-4 py-2 text-sm font-semibold text-white"
          >
            Qurilmani ro‘yxatga olish
          </button>
        </form>
      )}
    </div>
  );
}

export default function IotPage() {
  return (
    <AppShell
      title="IoT qurilmalar va jonli monitoring"
      subtitle="Sensorlar holati, kalibrlash nazorati, bufer sinxronizatsiyasi va real vaqtli grafiklar"
    >
      {(user) => <IotContent user={user} />}
    </AppShell>
  );
}
