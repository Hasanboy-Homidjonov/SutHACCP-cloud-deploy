'use client';

import React from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XOctagon,
  WifiOff,
  Clock,
  ShieldCheck,
} from 'lucide-react';

export function StatusBadge({ status }: { status: string }) {
  const s = (status || '').toUpperCase();

  if (
    s === 'NORMAL' ||
    s === 'ONLINE' ||
    s === 'APPROVED' ||
    s === 'ACTIVE' ||
    s === 'ACCEPTED' ||
    s === 'CLOSED' ||
    s === 'COMPLETED' ||
    s === 'RELEASED' ||
    s === 'RELEASED_AFTER_EVAL'
  ) {
    const labelMap: Record<string, string> = {
      NORMAL: 'Me’yorida',
      ONLINE: 'Online',
      APPROVED: 'Tasdiqlangan',
      ACTIVE: 'Faol',
      ACCEPTED: 'Qabul qilindi',
      CLOSED: 'Yopilgan',
      COMPLETED: 'Bajarilgan',
      RELEASED: 'Chiqarildi',
      RELEASED_AFTER_EVAL: 'Baholashdan so‘ng chiqarildi',
    };
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-900">
        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{labelMap[s] || s}</span>
      </span>
    );
  }

  if (
    s === 'WARNING' ||
    s === 'IN_PROGRESS' ||
    s === 'PENDING_APPROVAL' ||
    s === 'DRAFT' ||
    s === 'HOLD' ||
    s === 'PENDING' ||
    s === 'PENDING_REVIEW'
  ) {
    const labelMap: Record<string, string> = {
      WARNING: 'Ogohlantirish',
      IN_PROGRESS: 'Jarayonda',
      PENDING_APPROVAL: 'Tasdiqlash kutilmoqda',
      DRAFT: 'Qoralama',
      HOLD: 'Ushlab turish (HOLD)',
      PENDING: 'Kutilmoqda',
      PENDING_REVIEW: 'Baholash kutilmoqda',
    };
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-950">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{labelMap[s] || s}</span>
      </span>
    );
  }

  if (s === 'CRITICAL' || s === 'OPEN' || s === 'BLOCKED' || s === 'REJECTED' || s === 'DISPOSED') {
    const labelMap: Record<string, string> = {
      CRITICAL: 'Kritik og‘ish',
      OPEN: 'Ochiq og‘ish',
      BLOCKED: 'Bloklangan',
      REJECTED: 'Rad etilgan',
      DISPOSED: 'Utilizatsiya',
    };
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-3 py-1 text-sm font-semibold text-rose-900">
        <XOctagon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{labelMap[s] || s}</span>
      </span>
    );
  }

  if (s === 'OFFLINE' || s === 'NO_DATA' || s === 'UNKNOWN') {
    const labelMap: Record<string, string> = {
      OFFLINE: 'Offline / aloqa yo‘q',
      NO_DATA: 'Ma’lumot yo‘q',
      UNKNOWN: 'Ulanmagan',
    };
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-800">
        <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{labelMap[s] || s}</span>
      </span>
    );
  }

  if (s === 'PLANNED' || s === 'ARCHIVED') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-800">
        <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{s === 'PLANNED' ? 'Rejalashtirilgan' : 'Arxiv'}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-900">
      <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}
