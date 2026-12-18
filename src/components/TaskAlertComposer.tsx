'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Mail,
  Send,
  UserCheck,
  Users,
  Globe2,
} from 'lucide-react';
import type { Role } from '@/modules/auth/rbac';
import { ROLE_LABELS_UZ } from '@/modules/auth/rbac';

interface AssigneeOption {
  id: string;
  full_name: string;
  email: string;
  role: string;
  position_title: string;
}

interface TenantOption {
  id: string;
  name: string;
  email: string;
}

interface Props {
  userRole: Role;
  compact?: boolean;
  onSent?: () => void;
}

const TARGETABLE_ROLES: { value: Role; label: string }[] = [
  { value: 'OPERATOR', label: ROLE_LABELS_UZ.OPERATOR },
  { value: 'LAB_STAFF', label: ROLE_LABELS_UZ.LAB_STAFF },
  { value: 'HACCP_MANAGER', label: ROLE_LABELS_UZ.HACCP_MANAGER },
  { value: 'DIRECTOR', label: ROLE_LABELS_UZ.DIRECTOR },
  { value: 'COMPANY_ADMIN', label: ROLE_LABELS_UZ.COMPANY_ADMIN },
];

export function TaskAlertComposer({ userRole, compact = false, onSent }: Props) {
  const isSuperAdmin = userRole === 'SUPER_ADMIN';
  const canAssignTechTasks = userRole === 'HACCP_MANAGER' || userRole === 'DIRECTOR';

  const [assignees, setAssignees] = useState<AssigneeOption[]>([]);
  const [tenants, setTenants] = useState<TenantOption[]>([]);
  const [loadingTargets, setLoadingTargets] = useState(true);

  const [kind, setKind] = useState<'TASK' | 'ALERT'>('TASK');
  const [targetScope, setTargetScope] = useState<'ALL' | 'ROLE' | 'USER'>('ALL');
  const [targetRole, setTargetRole] = useState<string>('OPERATOR');
  const [assignedUserId, setAssignedUserId] = useState<string>('');
  const [tenantId, setTenantId] = useState<string>('');

  const [taskType, setTaskType] = useState<'MONITORING' | 'SANITATION' | 'LAB_SAMPLE' | 'GENERAL'>('GENERAL');
  const [severity, setSeverity] = useState<'INFO' | 'WARNING' | 'CRITICAL'>('WARNING');
  const [stageName, setStageName] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [sendEmail, setSendEmail] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    const ac = new AbortController();
    setLoadingTargets(true);
    fetch('/api/tasks/assignees', { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : { assignees: [], tenants: [] }))
      .then((d: { assignees?: AssigneeOption[]; tenants?: TenantOption[] }) => {
        if (ac.signal.aborted) return;
        const filteredAssignees = (d.assignees || []).filter((u) => u.role !== 'AUDITOR');
        setAssignees(filteredAssignees);
        setTenants(d.tenants || []);
        if (filteredAssignees.length && !assignedUserId) {
          setAssignedUserId(filteredAssignees[0].id);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!ac.signal.aborted) setLoadingTargets(false);
      });
    return () => {
      ac.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userRole]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!title.trim()) {
      setError('Sarlavha majburiy');
      return;
    }

    if (isSuperAdmin) {
      if (!message.trim()) {
        setError('Xabar matnini kiriting');
        return;
      }
      setSubmitting(true);
      try {
        const res = await fetch('/api/notifications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenantId: tenantId || undefined,
            severity,
            title: title.trim(),
            message: message.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'Yuborishda xatolik yuz berdi');
          return;
        }
        setSuccess(
          `Platforma xabarnomasi ${data.count ?? 1} ta korxonaga muvaffaqiyatli yuborildi.`
        );
        setTitle('');
        setMessage('');
        onSent?.();
      } catch {
        setError('Tarmoq xatosi');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (targetScope === 'USER' && !assignedUserId) {
      setError('Xodimni tanlang');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          title: title.trim(),
          message: message.trim(),
          stageName: stageName.trim(),
          taskType,
          severity,
          targetScope,
          targetRole: targetScope === 'ROLE' ? targetRole : undefined,
          assignedUserId: targetScope === 'USER' ? assignedUserId : null,
          sendEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Topshiriqni saqlashda xatolik');
        return;
      }

      const scopeLabel =
        targetScope === 'ALL'
          ? 'barcha xodimlarga'
          : targetScope === 'ROLE'
            ? `${ROLE_LABELS_UZ[targetRole as Role] || targetRole} roliga`
            : 'tanlangan xodimga';

      setSuccess(
        `${kind === 'ALERT' ? 'Ogohlantirish' : 'Vazifa'} ${scopeLabel} biriktirildi${
          data.emailedCount > 0 ? ` (${data.emailedCount} ta Email yuborildi)` : ''
        }.`
      );
      setTitle('');
      setMessage('');
      setStageName('');
      onSent?.();
    } catch {
      setError('Server bilan aloqa xatosi');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {!isSuperAdmin && (
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setKind('TASK')}
            className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
              kind === 'TASK'
                ? 'bg-white text-[#0F294A] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardCheck className="h-4 w-4" />
            Vazifa yuklatish
          </button>
          <button
            type="button"
            onClick={() => setKind('ALERT')}
            className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
              kind === 'ALERT'
                ? 'bg-white text-amber-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BellRing className="h-4 w-4" />
            Ogohlantirish / Ko‘rsatma
          </button>
        </div>
      )}

      {isSuperAdmin ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Qabul qiluvchi korxona
            </label>
            <select
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
              disabled={loadingTargets}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="">🌐 Barcha faol korxonalarga ({tenants.length} ta)</option>
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Muhimlik darajasi
            </label>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as 'INFO' | 'WARNING' | 'CRITICAL')}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="INFO">Ma’lumot (INFO)</option>
              <option value="WARNING">Ogohlantirish (WARNING)</option>
              <option value="CRITICAL">Kritik (CRITICAL + Telegram)</option>
            </select>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
              Kimga biriktirilsin?
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setTargetScope('ALL')}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                  targetScope === 'ALL'
                    ? 'border-[#0F294A] bg-[#0F294A] text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Globe2 className="h-3.5 w-3.5" />
                Hammaga
              </button>
              <button
                type="button"
                onClick={() => setTargetScope('ROLE')}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                  targetScope === 'ROLE'
                    ? 'border-[#0F294A] bg-[#0F294A] text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Rolga
              </button>
              <button
                type="button"
                onClick={() => setTargetScope('USER')}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                  targetScope === 'USER'
                    ? 'border-[#0F294A] bg-[#0F294A] text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" />
                Aniq xodimga
              </button>
            </div>
          </div>

          <div className={`grid gap-3 ${compact ? 'grid-cols-1' : 'sm:grid-cols-2'}`}>
            {targetScope === 'ROLE' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Maqsadli rol
                </label>
                <select
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {TARGETABLE_ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {targetScope === 'USER' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Xodimni tanlang
                </label>
                <select
                  value={assignedUserId}
                  onChange={(e) => setAssignedUserId(e.target.value)}
                  disabled={loadingTargets}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {assignees.length === 0 ? (
                    <option value="">Faol xodimlar topilmadi</option>
                  ) : (
                    assignees.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name} ({ROLE_LABELS_UZ[u.role as Role] || u.role})
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            {kind === 'TASK' ? (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Vazifa turi
                </label>
                <select
                  value={taskType}
                  onChange={(e) =>
                    setTaskType(
                      e.target.value as 'MONITORING' | 'SANITATION' | 'LAB_SAMPLE' | 'GENERAL'
                    )
                  }
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="GENERAL">Umumiy ko‘rsatma / Topshiriq</option>
                  <option value="SANITATION">Sanitariya va tozalash</option>
                  {canAssignTechTasks && (
                    <>
                      <option value="MONITORING">CCP / Texnologik monitoring</option>
                      <option value="LAB_SAMPLE">Laboratoriya namunasi</option>
                    </>
                  )}
                </select>
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Ogohlantirish darajasi
                </label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as 'INFO' | 'WARNING' | 'CRITICAL')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="INFO">Eslatma (INFO)</option>
                  <option value="WARNING">Ogohlantirish (WARNING)</option>
                  <option value="CRITICAL">Zudlik bilan / Kritik (Email + Telegram)</option>
                </select>
              </div>
            )}
          </div>
        </div>
      )}

      <div className={`grid gap-3 ${!isSuperAdmin && kind === 'TASK' && !compact ? 'sm:grid-cols-2' : ''}`}>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">
            {kind === 'ALERT' || isSuperAdmin ? 'Xabar sarlavhasi *' : 'Vazifa nomi *'}
          </label>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              isSuperAdmin
                ? 'Masalan: Tizim yangilanishi yoki profilaktika'
                : kind === 'ALERT'
                  ? 'Masalan: Bugun sovutish kamerasi haroratini alohida tekshiring'
                  : 'Masalan: Pasterizator harorati va muhrini tekshirish'
            }
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          />
        </div>
        {!isSuperAdmin && kind === 'TASK' && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Jarayon bosqichi / Sex (ixtiyoriy)
            </label>
            <input
              value={stageName}
              onChange={(e) => setStageName(e.target.value)}
              placeholder="Masalan: Pasterizatsiya (L1-SUT)"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>
        )}
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-600">
          {isSuperAdmin ? 'Batafsil xabar *' : 'Batafsil izoh / ko‘rsatma'}
        </label>
        <textarea
          rows={compact ? 2 : 3}
          required={isSuperAdmin}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Nima bajarilishi yoki nimaga e’tibor berilishi kerakligini yozing..."
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        />
      </div>

      {!isSuperAdmin && (
        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={sendEmail}
            onChange={(e) => setSendEmail(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-[#0F294A]"
          />
          <Mail className="h-3.5 w-3.5 text-slate-500" />
          <span>Qabul qiluvchining Email manziliga ham xabar yuborish</span>
        </label>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={submitting}
          className="gradient-bg inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-60"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          <span>
            {submitting
              ? 'Yuborilmoqda...'
              : isSuperAdmin
                ? 'Xabarnoma yuborish'
                : kind === 'ALERT'
                  ? 'Ogohlantirish yuborish'
                  : 'Vazifani biriktirish'}
          </span>
        </button>
      </div>
    </form>
  );
}
