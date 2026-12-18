'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { AdminTelegramConnectCard } from '@/components/AdminTelegramConnectCard';
import {
  Building2,
  Users,
  Database,
  Plus,
  Factory,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Mail,
  Eye,
  EyeOff,
  KeyRound,
} from 'lucide-react';
import { hasPermission } from '@/modules/auth/rbac';
import { detectPhoneCountry } from '@/lib/validation/enterprise';

interface TenantProfile {
  id: string;
  name: string;
  stir_code: string;
  legal_address: string;
  phone: string;
  email: string;
  timezone: string;
  retention_days: number;
}

interface Site {
  id: string;
  name: string;
  address: string;
  site_type: string;
}

interface Line {
  id: string;
  site_id: string;
  site_name: string;
  name: string;
  code: string;
  is_active: boolean;
}

interface EquipmentItem {
  id: string;
  name: string;
  code: string;
  equipment_type: string;
}

interface TenantUser {
  id: string;
  email: string;
  login: string;
  full_name: string;
  role: string;
  membership_status: string;
}

interface PlatformTenant {
  id: string;
  name: string;
  stir_code: string;
  status: string;
  email: string;
  phone?: string;
  telegram_username?: string;
}

interface PlatformRequest {
  id: string;
  company_name: string;
  stir_code: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  notes: string;
  desired_login?: string;
  telegram_username?: string;
  telegram_verified?: boolean;
  status: string;
  created_at: string;
}

interface EmailOutboxItem {
  id: string;
  recipient_email: string;
  recipient_name: string;
  subject: string;
  login_preview: string;
  message_body: string;
  delivery_status: string;
  created_at: string;
}

interface BackupRun {
  id: string;
  file_path: string;
  size_bytes: number;
  status: string;
  notes: string;
  created_at: string;
}

function SettingsContent({ user }: { user: ClientUser }) {
  const [profile, setProfile] = useState<TenantProfile | null>(null);
  const [sites, setSites] = useState<Site[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [equipment, setEquipment] = useState<EquipmentItem[]>([]);
  const [users, setUsers] = useState<TenantUser[]>([]);
  const [platformTenants, setPlatformTenants] = useState<PlatformTenant[]>([]);
  const [platformRequests, setPlatformRequests] = useState<PlatformRequest[]>([]);
  const [emailOutbox, setEmailOutbox] = useState<EmailOutboxItem[]>([]);
  const [backups, setBackups] = useState<BackupRun[]>([]);
  const [msg, setMsg] = useState('');

  // Profile edit
  const [retentionDays, setRetentionDays] = useState(1825);
  const [timezone, setTimezone] = useState('Asia/Tashkent');
  const [address, setAddress] = useState('');

  // Site & Line forms
  const [siteName, setSiteName] = useState('');
  const [lineSiteId, setLineSiteId] = useState('');
  const [lineCode, setLineCode] = useState('');
  const [lineName, setLineName] = useState('');

  // Invite user form
  const [uEmail, setUEmail] = useState('');
  const [uLogin, setULogin] = useState('');
  const [uPassword, setUPassword] = useState('');
  const [uShowPass, setUShowPass] = useState(false);
  const [uName, setUName] = useState('');
  const [uRole, setURole] = useState('OPERATOR');

  // Platform new tenant form
  const [tName, setTName] = useState('');
  const [tStir, setTStir] = useState('');
  const [tEmail, setTEmail] = useState('');
  const [tLogin, setTLogin] = useState('');

  const isPlatformAdmin = user.role === 'SUPER_ADMIN';
  const canManageTenant = hasPermission(user.role, 'company.manage');
  const canManageUsers = hasPermission(user.role, 'users.view');
  const canManageBackups = hasPermission(user.role, 'backups.manage');

  async function loadAll(signal?: AbortSignal) {
    if (isPlatformAdmin) {
      const pt = await fetch('/api/platform/tenants', { signal }).then((r) => (r.ok ? r.json() : null));
      if (pt?.tenants) setPlatformTenants(pt.tenants);
      if (pt?.requests) setPlatformRequests(pt.requests);
      if (pt?.emailOutbox) setEmailOutbox(pt.emailOutbox);
    } else {
      const prof = await fetch('/api/tenant/profile', { signal }).then((r) => (r.ok ? r.json() : null));
      if (prof?.tenant) {
        setProfile(prof.tenant);
        setRetentionDays(prof.tenant.retention_days ?? 1825);
        setTimezone(prof.tenant.timezone ?? 'Asia/Tashkent');
        setAddress(prof.tenant.legal_address ?? '');
      }
      if (prof?.sites) {
        setSites(prof.sites);
        if (prof.sites.length && !lineSiteId) setLineSiteId(prof.sites[0].id);
      }
      if (prof?.lines) setLines(prof.lines);
      if (prof?.equipment) setEquipment(prof.equipment);
    }
    if (canManageUsers) {
      const uRes = await fetch('/api/users', { signal }).then((r) => (r.ok ? r.json() : null));
      if (uRes?.users) setUsers(uRes.users);
      if (!isPlatformAdmin && uRes?.emailOutbox) setEmailOutbox(uRes.emailOutbox);
    }
    if (canManageBackups) {
      const bRes = await fetch('/api/backups', { signal }).then((r) => (r.ok ? r.json() : null));
      if (bRes?.backups) setBackups(bRes.backups);
    }
  }

  useEffect(() => {
    const ac = new AbortController();
    loadAll(ac.signal).catch(() => undefined);
    return () => ac.abort();
  }, []);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/tenant/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'UPDATE_PROFILE',
        legalAddress: address,
        timezone,
        retentionDays,
      }),
    });
    if (res.ok) {
      setMsg('Korxona sozlamalari va saqlash muddati yangilandi.');
      await loadAll();
    }
  }

  async function addSite(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/tenant/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ADD_SITE', name: siteName }),
    });
    if (res.ok) {
      setSiteName('');
      setMsg('Yangi ishlab chiqarish joyi (sex) qo‘shildi.');
      await loadAll();
    }
  }

  async function addLine(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/tenant/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'ADD_LINE',
        siteId: lineSiteId,
        code: lineCode,
        name: lineName,
      }),
    });
    if (res.ok) {
      setLineCode('');
      setLineName('');
      setMsg('Yangi ishlab chiqarish liniyasi qo‘shildi.');
      await loadAll();
    }
  }

  function generateQuickPassword() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    let middle = '';
    for (let i = 0; i < 6; i += 1) {
      middle += chars[Math.floor(Math.random() * chars.length)];
    }
    setUPassword(`Hc${middle}!1`);
    setUShowPass(true);
  }

  async function inviteUser(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: uEmail,
        login: uLogin,
        password: uPassword,
        fullName: uName,
        role: uRole,
        sendEmail: true,
        mustChangePassword: true,
      }),
    });
    const j = (await res.json()) as { error?: string; email?: string; emailPreview?: string };
    if (!res.ok) {
      setMsg(j.error || 'Foydalanuvchini qo‘shishda xato');
      return;
    }
    const targetMail = j.email || uEmail;
    setUEmail('');
    setULogin('');
    setUPassword('');
    setUName('');
    setMsg(`Foydalanuvchi yaratildi va kirish ma’lumotlari (${targetMail}) Email manziliga yuborildi.`);
    await loadAll();
  }

  async function toggleUserStatus(id: string, current: string) {
    const next = current === 'ACTIVE' ? 'BLOCKED' : 'ACTIVE';
    await fetch(`/api/users/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    await loadAll();
  }

  async function createTenant(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    const res = await fetch('/api/platform/tenants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: tName,
        stirCode: tStir,
        adminEmail: tEmail,
        adminLogin: tLogin,
        sendEmail: true,
        mustChangePassword: true,
      }),
    });
    const j = (await res.json()) as {
      error?: string;
      adminLogin?: string;
      adminEmail?: string;
      tempPassword?: string;
      emailDeliveryStatus?: string;
    };
    if (!res.ok) {
      setMsg(j.error || 'Korxona yaratishda xatolik');
      return;
    }
    setTName('');
    setTStir('');
    setTEmail('');
    setTLogin('');
    const statusNote =
      j.emailDeliveryStatus === 'SENT_SMTP'
        ? `Email (${j.adminEmail || tEmail}) manziliga yuborildi`
        : `Email jurnaliga yozildi (${j.adminEmail || tEmail})`;
    setMsg(
      `Yangi korxona (tenant) yaratildi va faollashtirildi. Admin logini: ${j.adminLogin || tLogin} | Vaqtinchalik parol: ${j.tempPassword || 'yuborildi'} (${statusNote}).`
    );
    await loadAll();
  }

  async function approveRegistrationRequest(reqRow: PlatformRequest) {
    setMsg('');
    const cleanPrefix = reqRow.contact_email
      .split('@')[0]
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 14) || 'admin';
    const fallbackLogin = `${cleanPrefix}_${reqRow.stir_code.slice(-4)}`.toLowerCase();
    const chosenLogin = (reqRow.desired_login || '').trim().toLowerCase() || fallbackLogin;
    const hasPhone = Boolean(reqRow.contact_phone?.trim());

    const res = await fetch('/api/platform/tenants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestId: reqRow.id,
        name: reqRow.company_name,
        stirCode: reqRow.stir_code,
        phone: reqRow.contact_phone,
        adminEmail: reqRow.contact_email,
        adminLogin: chosenLogin,
        adminFullName: reqRow.contact_name,
        adminPosition: 'Korxona administratori',
        adminRole: 'COMPANY_ADMIN',
        sendSms: hasPhone,
      }),
    });
    const j = (await res.json()) as {
      error?: string;
      adminLogin?: string;
      tempPassword?: string;
      usedApplicantPassword?: boolean;
      telegramSent?: boolean;
      adminEmail?: string;
      emailPreview?: string;
    };
    if (!res.ok) {
      setMsg(j.error || 'So‘rovni tasdiqlashda xatolik');
      return;
    }
    const passInfo = j.usedApplicantPassword
      ? 'Ariza beruvchi o‘zi yaratgan parol saqlandi'
      : `Vaqtinchalik parol: ${j.tempPassword || 'Haccp2026!'}`;
    const tgNote = j.telegramSent ? ' | Telegram botga ruxsat xabari yuborildi' : '';
    const emailNote =
      j.emailPreview && j.adminEmail
        ? ` | ${j.adminEmail} manziliga Email xabarnoma yuborildi`
        : '';
    setMsg(
      `“${reqRow.company_name}” so‘rovi tasdiqlandi va korxona administratori akkaunti yaratildi! ` +
        `Login: ${j.adminLogin || chosenLogin} | ${passInfo}${tgNote}${emailNote}.`
    );
    await loadAll();
  }

  async function rejectRegistrationRequest(reqRow: PlatformRequest) {
    setMsg('');
    const res = await fetch('/api/platform/tenants', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId: reqRow.id, status: 'REJECTED' }),
    });
    const j = (await res.json()) as {
      ok?: boolean;
      emailPreview?: string;
      telegramSent?: boolean;
      email?: string;
    };
    if (res.ok) {
      setMsg(
        `“${reqRow.company_name}” ro‘yxatdan o‘tish so‘rovi rad etildi.` +
          (j.telegramSent ? ' Telegram bot orqali xabardor qilindi.' : '') +
          (j.emailPreview && j.email ? ` ${j.email} manziliga avtomatik Email xabar yuborildi.` : '')
      );
      await loadAll();
    }
  }

  async function toggleTenantStatus(id: string, current: string) {
    const next = current === 'ACTIVE' ? 'BLOCKED' : 'ACTIVE';
    await fetch(`/api/platform/tenants/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    await loadAll();
  }

  async function runBackup() {
    setMsg('');
    const res = await fetch('/api/backups', { method: 'POST' });
    const j = (await res.json()) as { verifiedRestore?: boolean; fileName?: string };
    if (res.ok) {
      setMsg(`Zaxira nusxa yaratildi va tiklanish tekshirildi: ${j.fileName}`);
      await loadAll();
    }
  }

  return (
    <div className="space-y-6">
      {msg && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-[#185FA5]">
          {msg}
        </div>
      )}

      {isPlatformAdmin ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <div>
              <strong>Platforma administratori rejimi (TZ §4.1):</strong> Siz faqat korxonalar reyestri,
              faollashtirish/bloklash va texnik zaxira holatini boshqarasiz. Korxonalarning ichki ishlab
              chiqarish va HACCP yozuvlari maxfiylik tamoyiliga ko‘ra ko‘rsatilmaydi.
            </div>
            <Link
              href="/platform/tenants/new"
              className="gradient-bg inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Yangi korxonani to‘liq qo‘shish (Email)
            </Link>
          </div>

          <AdminTelegramConnectCard />

          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  Korxonalarning ro‘yxatdan o‘tish so‘rovlari ({platformRequests.filter((r) => r.status === 'PENDING').length} ta yangi)
                </h3>
                <p className="text-xs text-gray-500">
                  «/register» orqali yuborilgan arizalarni ko‘rib chiqing va alohida korxona akkauntini faollashtiring.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Yangilash
              </button>
            </div>

            {platformRequests.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-200 p-4 text-center text-sm text-gray-500">
                Hozircha ro‘yxatdan o‘tish so‘rovlari kelib tushmagan.
              </div>
            ) : (
              <div className="space-y-2.5">
                {platformRequests.map((reqRow) => (
                  <div
                    key={reqRow.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 p-3.5 text-sm"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-gray-900">{reqRow.company_name}</span>
                        <span className="rounded bg-gray-100 px-2 py-0.5 font-mono text-xs text-gray-700">
                          STIR: {reqRow.stir_code}
                        </span>
                        {reqRow.desired_login && (
                          <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-800">
                            Login: {reqRow.desired_login}
                          </span>
                        )}
                        {reqRow.telegram_verified && (
                          <span className="rounded bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-800">
                            Telegram: {reqRow.telegram_username ? `@${reqRow.telegram_username}` : 'Ulangan ✓'}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-600">
                        <span>
                          Mas’ul: <strong>{reqRow.contact_name}</strong> • {reqRow.contact_email}
                        </span>
                        {reqRow.contact_phone && (
                          <span className="inline-flex items-center gap-1">
                            • {reqRow.contact_phone}
                            {detectPhoneCountry(reqRow.contact_phone).badge && (
                              <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0F3D6E]">
                                {detectPhoneCountry(reqRow.contact_phone).badge}
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                      {reqRow.notes && (
                        <div className="text-xs text-gray-500">Izoh: {reqRow.notes}</div>
                      )}
                      <div className="text-[11px] text-gray-400">
                        Sana: {new Date(reqRow.created_at).toLocaleString('uz-UZ')}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={reqRow.status} />
                      {reqRow.status === 'PENDING' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void approveRegistrationRequest(reqRow)}
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Tasdiqlash va Akkaunt yaratish
                          </button>
                          <button
                            type="button"
                            onClick={() => void rejectRegistrationRequest(reqRow)}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Rad etish
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={createTenant} className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-bold">
              <Plus className="h-4 w-4 text-[#185FA5]" />
              Yangi korxona (tenant) yaratish
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <input
                required
                value={tName}
                onChange={(e) => setTName(e.target.value)}
                placeholder="Korxona nomi"
                className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
              />
              <input
                required
                type="text"
                inputMode="numeric"
                maxLength={9}
                pattern="[0-9]{9}"
                value={tStir}
                onChange={(e) => setTStir(e.target.value.replace(/[^0-9]/g, '').slice(0, 9))}
                placeholder="STIR (9 raqam)"
                className="rounded-xl border border-gray-300 px-3 py-2 font-mono text-sm"
              />
              <input
                required
                type="email"
                value={tEmail}
                onChange={(e) => setTEmail(e.target.value)}
                placeholder="Admin email"
                className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
              />
              <input
                required
                value={tLogin}
                onChange={(e) => setTLogin(e.target.value)}
                placeholder="Admin login"
                className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="gradient-bg mt-3 rounded-xl px-4 py-2 text-sm font-semibold text-white"
            >
              Korxonani faollashtirish
            </button>
          </form>

          <div className="rounded-2xl border border-gray-200 bg-white p-4">
            <h3 className="mb-3 text-sm font-bold">Ro‘yxatdan o‘tgan korxonalar</h3>
            <div className="space-y-2">
              {platformTenants.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 p-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-gray-900">{t.name}</div>
                    <div className="flex flex-wrap items-center gap-1.5 text-gray-500">
                      <span>
                        STIR: {t.stir_code} • {t.email}
                      </span>
                      {t.phone && (
                        <span className="inline-flex items-center gap-1">
                          • {t.phone}
                          {detectPhoneCountry(t.phone).badge && (
                            <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0F3D6E]">
                              {detectPhoneCountry(t.phone).badge}
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={t.status} />
                    <button
                      type="button"
                      onClick={() => toggleTenantStatus(t.id, t.status)}
                      className="rounded-lg border border-gray-300 px-2.5 py-1 font-semibold hover:bg-gray-50"
                    >
                      {t.status === 'ACTIVE' ? 'Bloklash' : 'Faollashtirish'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-gray-200 bg-white p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-bold text-gray-900">
              <Mail className="h-4 w-4 text-[#185FA5]" />
              Yuborilgan Email xabarlar jurnali (Tasdiqlash, kirish va rad etish)
            </div>
            {emailOutbox.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-200 p-3 text-center text-xs text-gray-500">
                Hozircha Email xabarlar yuborilmagan.
              </div>
            ) : (
              <div className="space-y-2">
                {emailOutbox.map((em) => (
                  <div key={em.id} className="rounded-xl border border-gray-200 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-gray-900">
                        <span>{em.recipient_name || 'Foydalanuvchi'}</span>
                        <span className="text-[#185FA5]">• {em.recipient_email}</span>
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                          {em.delivery_status}
                        </span>
                      </div>
                      <span className="text-[11px] text-gray-400">
                        {new Date(em.created_at).toLocaleString('uz-UZ')}
                      </span>
                    </div>
                    <div className="mt-1 font-semibold text-gray-800">{em.subject}</div>
                    <p className="mt-1 whitespace-pre-line rounded-lg bg-slate-50 px-2.5 py-1.5 text-gray-700">
                      {em.message_body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        profile && (
          <div className="space-y-5">
            {canManageTenant && <AdminTelegramConnectCard />}
            <div className="rounded-2xl border border-gray-200 bg-white p-5">
              <div className="flex items-center gap-2 text-base font-bold text-gray-900">
                <Building2 className="h-5 w-5 text-[#185FA5]" />
                Korxona profili va tizim sozlamalari
              </div>
              <div className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
                <div>
                  <div className="text-xs text-gray-500">Yuridik nomi</div>
                  <div className="font-semibold">{profile.name}</div>
                </div>
                <div>
                  <div className="text-xs text-gray-500">STIR</div>
                  <div className="font-mono font-semibold">{profile.stir_code}</div>
                </div>
                <div>
                  <div className="text-xs text-gray-500">Aloqa</div>
                  <div className="font-semibold">
                    {profile.phone || '—'} • {profile.email || '—'}
                  </div>
                </div>
              </div>

              {canManageTenant && (
                <form onSubmit={saveProfile} className="mt-4 grid gap-3 border-t border-gray-100 pt-4 sm:grid-cols-4">
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Yuridik manzil"
                    className="rounded-xl border border-gray-300 px-3 py-2 text-sm sm:col-span-2"
                  />
                  <select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
                  >
                    <option value="Asia/Tashkent">Asia/Tashkent (UTC+5)</option>
                    <option value="Asia/Samarkand">Asia/Samarkand (UTC+5)</option>
                    <option value="UTC">UTC</option>
                  </select>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={30}
                      max={3650}
                      value={retentionDays}
                      onChange={(e) => setRetentionDays(Number(e.target.value))}
                      title="Yozuvlarni saqlash muddati (kun)"
                      className="w-24 rounded-xl border border-gray-300 px-3 py-2 text-sm"
                    />
                    <button
                      type="submit"
                      className="gradient-bg flex-1 rounded-xl px-3 py-2 text-xs font-bold text-white"
                    >
                      Saqlash
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Sites, Lines & Equipment */}
            <div className="rounded-2xl border border-gray-200 bg-white p-5">
              <div className="mb-3 flex items-center gap-2 text-base font-bold text-gray-900">
                <Factory className="h-5 w-5 text-[#185FA5]" />
                Ishlab chiqarish joylari, liniyalar va uskunalar
              </div>
              <div className="grid gap-4 sm:grid-cols-3 text-xs">
                <div>
                  <div className="mb-1.5 font-bold text-gray-700">Sex / joylar ({sites.length})</div>
                  <ul className="space-y-1 text-gray-600">
                    {sites.map((s) => (
                      <li key={s.id} className="rounded-lg bg-gray-50 px-2.5 py-1.5">
                        <strong>{s.name}</strong> ({s.site_type})
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="mb-1.5 font-bold text-gray-700">Liniyalar ({lines.length})</div>
                  <ul className="space-y-1 text-gray-600">
                    {lines.map((l) => (
                      <li key={l.id} className="rounded-lg bg-gray-50 px-2.5 py-1.5">
                        <span className="font-mono font-bold text-[#185FA5]">{l.code}</span> — {l.name}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="mb-1.5 font-bold text-gray-700">Uskunalar ({equipment.length})</div>
                  <ul className="space-y-1 text-gray-600">
                    {equipment.map((eq) => (
                      <li key={eq.id} className="rounded-lg bg-gray-50 px-2.5 py-1.5">
                        <span className="font-mono font-bold">{eq.code}</span> — {eq.name}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {canManageTenant && (
                <div className="mt-4 grid gap-3 border-t border-gray-100 pt-4 sm:grid-cols-2">
                  <form onSubmit={addSite} className="flex gap-2">
                    <input
                      required
                      value={siteName}
                      onChange={(e) => setSiteName(e.target.value)}
                      placeholder="Yangi sex / filial nomi"
                      className="flex-1 rounded-xl border border-gray-300 px-3 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-[#185FA5]"
                    >
                      + Sex qo‘shish
                    </button>
                  </form>

                  <form onSubmit={addLine} className="flex flex-wrap gap-2">
                    <select
                      value={lineSiteId}
                      onChange={(e) => setLineSiteId(e.target.value)}
                      className="rounded-xl border border-gray-300 px-2.5 py-2 text-xs"
                    >
                      {sites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <input
                      required
                      value={lineCode}
                      onChange={(e) => setLineCode(e.target.value)}
                      placeholder="Kod (L3)"
                      className="w-20 rounded-xl border border-gray-300 px-2.5 py-2 text-xs"
                    />
                    <input
                      required
                      value={lineName}
                      onChange={(e) => setLineName(e.target.value)}
                      placeholder="Liniya nomi"
                      className="flex-1 rounded-xl border border-gray-300 px-2.5 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-[#185FA5]"
                    >
                      + Liniya
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        )
      )}

      {canManageUsers && (
        <div id="users" className="scroll-mt-20 rounded-2xl border border-gray-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-base font-bold text-gray-900">
              <Users className="h-5 w-5 text-[#185FA5]" />
              Korxona foydalanuvchilari va rollari
            </div>
            <Link
              href="/hr/onboarding"
              className="gradient-bg inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white shadow-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Kadrlar / Yangi xodim (Email va hujjat)
            </Link>
          </div>

          <form onSubmit={inviteUser} className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <input
              required
              value={uName}
              onChange={(e) => setUName(e.target.value)}
              placeholder="F.I.Sh. *"
              className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
            />
            <input
              required
              value={uLogin}
              onChange={(e) => setULogin(e.target.value)}
              placeholder="Login *"
              className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
            />
            <div className="relative flex items-center">
              <input
                required
                minLength={8}
                type={uShowPass ? 'text' : 'password'}
                value={uPassword}
                onChange={(e) => setUPassword(e.target.value)}
                placeholder="Parol (min 8) *"
                className="w-full rounded-xl border border-gray-300 py-2 pl-3 pr-16 text-sm"
              />
              <div className="absolute right-1.5 flex items-center gap-1">
                <button
                  type="button"
                  onClick={generateQuickPassword}
                  title="Avtomatik parol yaratish"
                  className="rounded-md bg-slate-100 p-1 text-slate-600 hover:bg-slate-200"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setUShowPass((v) => !v)}
                  title={uShowPass ? 'Yashirish' : 'Ko‘rsatish'}
                  className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
                >
                  {uShowPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
            <input
              required
              type="email"
              value={uEmail}
              onChange={(e) => setUEmail(e.target.value)}
              placeholder="Email *"
              className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
            />
            <select
              value={uRole}
              onChange={(e) => setURole(e.target.value)}
              className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
            >
              <option value="OPERATOR">Operator</option>
              <option value="HACCP_MANAGER">HACCP menejeri</option>
              <option value="DIRECTOR">Korxona rahbari</option>
              <option value="LAB_STAFF">Laboratoriya xodimi</option>
              <option value="AUDITOR">Auditor (faqat o‘qish)</option>
              <option value="COMPANY_ADMIN">Korxona administratori</option>
            </select>
            <button
              type="submit"
              className="gradient-bg rounded-xl px-4 py-2 text-sm font-semibold text-white"
            >
              Taklif qilish
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-gray-200 bg-gray-50 text-gray-600">
                <tr>
                  <th className="px-3 py-2">F.I.Sh.</th>
                  <th className="px-3 py-2">Login / Email</th>
                  <th className="px-3 py-2">Rol</th>
                  <th className="px-3 py-2">Holat</th>
                  <th className="px-3 py-2">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-3 py-2 font-semibold">{u.full_name}</td>
                    <td className="px-3 py-2">
                      {u.login} ({u.email})
                    </td>
                    <td className="px-3 py-2 font-mono">{u.role}</td>
                    <td className="px-3 py-2">
                      <StatusBadge status={u.membership_status} />
                    </td>
                    <td className="px-3 py-2">
                      {u.id === user.id ? (
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                          Siz (joriy)
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleUserStatus(u.id, u.membership_status)}
                          className="rounded-lg border border-gray-300 px-2 py-1 font-semibold hover:bg-gray-50"
                        >
                          {u.membership_status === 'ACTIVE' ? 'Bloklash' : 'Faollashtirish'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {emailOutbox.length > 0 && (
            <div className="mt-5 border-t border-gray-100 pt-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold text-gray-800">
                <Mail className="h-4 w-4 text-[#185FA5]" />
                Xodimlarga yuborilgan Email xabarlar tarixi
              </div>
              <div className="space-y-2">
                {emailOutbox.slice(0, 6).map((em) => (
                  <div key={em.id} className="rounded-xl border border-gray-200 p-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-gray-900">
                        {em.recipient_name} • <span className="text-[#185FA5]">{em.recipient_email}</span>
                      </span>
                      <span className="text-[11px] text-gray-400">
                        {new Date(em.created_at).toLocaleString('uz-UZ')}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-line rounded bg-slate-50 px-2 py-1 text-gray-700">
                      {em.message_body}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {canManageBackups && (
        <div id="backups" className="scroll-mt-20 rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-base font-bold text-gray-900">
              <Database className="h-5 w-5 text-[#185FA5]" />
              Zaxira nusxa va tiklash tekshiruvi (FR-15)
            </div>
            <button
              type="button"
              onClick={runBackup}
              className="gradient-bg rounded-xl px-4 py-2 text-xs font-bold text-white"
            >
              Zaxira nusxa yaratish va tekshirish
            </button>
          </div>
          <div className="mt-3 space-y-2">
            {backups.map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2 text-xs"
              >
                <div>
                  <strong className="font-mono">{b.file_path}</strong> ({b.size_bytes} bayt) — {b.notes}
                </div>
                <StatusBadge status={b.status === 'VERIFIED_RESTORE' ? 'ACTIVE' : b.status} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function SettingsPage() {
  return (
    <AppShell
      title="Sozlamalar, foydalanuvchilar va zaxira"
      subtitle="Korxona profili, sex/liniyalar, RBAC rollar, zaxira nusxalar va platforma boshqaruvi"
    >
      {(user) => <SettingsContent user={user} />}
    </AppShell>
  );
}
