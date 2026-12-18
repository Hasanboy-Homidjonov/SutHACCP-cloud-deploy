'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell, type ClientUser } from '@/components/AppShell';
import {
  UserPlus,
  User,
  Briefcase,
  FileText,
  Mail,
  Send,
  CheckCircle2,
  ArrowLeft,
} from 'lucide-react';
import type { CountryCode } from 'libphonenumber-js';
import { InternationalPhoneInput } from '@/components/form/InternationalPhoneInput';
import {
  validateEmail,
  validateInternationalPhone,
  validatePersonName,
} from '@/lib/validation/enterprise';

interface LineOption {
  id: string;
  name: string;
  code: string;
}

interface EmailRow {
  id: string;
  recipient_email: string;
  recipient_name: string;
  subject?: string;
  login_preview: string;
  message_body: string;
  created_at: string;
}

const ROLE_OPTIONS = [
  {
    value: 'OPERATOR',
    label: 'OPERATOR (Ishlab chiqarish operatori)',
    note: 'Faqat biriktirilgan liniyada o‘lchovlarni kiritish va ko‘rish huquqi',
  },
  {
    value: 'LAB_STAFF',
    label: 'LABORATORIYA XODIMI',
    note: 'Xom sut va tayyor mahsulot namunalari hamda sinov protokollari',
  },
  {
    value: 'HACCP_MANAGER',
    label: 'HACCP MENEJERI',
    note: 'Xavf tahlili, CCP/OPRP, mahsulot/texnologik sxema, tuzatuvchi harakatlar va verifikatsiya',
  },
  {
    value: 'DIRECTOR',
    label: 'KORXONA RAHBARI',
    note: 'Dashboard, tasdiqlash, hisobotlar va kritik ogohlantirishlar',
  },
  {
    value: 'AUDITOR',
    label: 'AUDITOR / TEKSHIRUVCHI',
    note: 'Faqat o‘qish (Read-Only) rejimida hujjat va audit dalillari',
  },
  {
    value: 'COMPANY_ADMIN',
    label: 'KORXONA ADMINISTRATORI',
    note: 'Korxona profili, xodimlar, liniyalar va sensorlarni boshqarish',
  },
];

const POSITION_OPTIONS = [
  'Sut pasterizatsiyasi liniyasi operatori',
  'Qatiq va fermentatsiya sexi operatori',
  'Qadoqlash liniyasi operatori',
  'Bosh texnolog',
  'Sifat nazorati / Laborant',
  'HACCP jamoasi rahbari',
  'Smena ustasi',
];

function HrOnboardingContent({ user }: { user: ClientUser }) {
  const [lines, setLines] = useState<LineOption[]>([]);
  const [emailHistory, setEmailHistory] = useState<EmailRow[]>([]);

  const [lastName, setLastName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>('UZ');
  const [phoneRejectErr, setPhoneRejectErr] = useState('');
  const [jshshir, setJshshir] = useState('');
  const [email, setEmail] = useState('');

  const [role, setRole] = useState('OPERATOR');
  const [positionTitle, setPositionTitle] = useState(POSITION_OPTIONS[0]);
  const [lineId, setLineId] = useState('');
  const [shiftName, setShiftName] = useState('2-smena (Kunduzgi)');
  const [hiredDate, setHiredDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [contractFile, setContractFile] = useState<File | null>(null);
  const [medicalFile, setMedicalFile] = useState<File | null>(null);
  const [customPassword, setCustomPassword] = useState('');
  const [sendEmail, setSendEmail] = useState(true);
  const [mustChangePassword, setMustChangePassword] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdInfo, setCreatedInfo] = useState<{
    fullName: string;
    login: string;
    tempPassword: string;
    emailPreview: string;
    email: string;
  } | null>(null);

  async function loadContext() {
    const [profRes, usrRes] = await Promise.all([
      fetch('/api/tenant/profile').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/users').then((r) => (r.ok ? r.json() : null)),
    ]);
    if (profRes?.lines) {
      setLines(profRes.lines);
      if (profRes.lines.length > 0 && !lineId) {
        setLineId(profRes.lines[0].id);
      }
    }
    if (usrRes?.emailOutbox) setEmailHistory(usrRes.emailOutbox);
  }

  useEffect(() => {
    void loadContext();
  }, []);

  const roleMeta = ROLE_OPTIONS.find((r) => r.value === role) ?? ROLE_OPTIONS[0];
  const fullNamePreview = [lastName, firstName, middleName].filter(Boolean).join(' ') || 'Yangi Xodim';
  const loginPreview = firstName.trim()
    ? `${firstName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'xodim'}_op`
    : 'farrux_op1';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setCreatedInfo(null);

    const combinedName = [lastName, firstName, middleName].filter(Boolean).join(' ');
    const nameCheck = validatePersonName(combinedName);
    if (!nameCheck.valid) {
      setError(nameCheck.error || 'Mas’ul shaxsning ism-familiyasini kiriting.');
      return;
    }
    const phCheck = validateInternationalPhone(phone, phoneCountry, true);
    if (!phCheck.valid) {
      setError(phCheck.error || 'Telefon raqamini to‘liq kiriting.');
      return;
    }
    if (sendEmail || email.trim()) {
      const emCheck = validateEmail(email, sendEmail);
      if (!emCheck.valid) {
        setError(emCheck.error || 'To‘g‘ri elektron pochta manzilini kiriting.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.set('firstName', firstName.trim());
      fd.set('lastName', lastName.trim());
      fd.set('middleName', middleName.trim());
      fd.set('fullName', nameCheck.sanitized);
      fd.set('phone', phCheck.sanitized);
      fd.set('jshshir', jshshir);
      fd.set('email', email.trim());
      if (customPassword.trim()) fd.set('password', customPassword.trim());
      fd.set('role', role);
      fd.set('positionTitle', positionTitle);
      fd.set('shiftName', shiftName);
      fd.set('hiredDate', hiredDate);
      fd.set('assignedLineIds', JSON.stringify(lineId ? [lineId] : []));
      fd.set('sendEmail', String(sendEmail));
      fd.set('mustChangePassword', String(mustChangePassword));
      if (contractFile) fd.set('contractFile', contractFile);
      if (medicalFile) fd.set('medicalFile', medicalFile);

      const res = await fetch('/api/users', { method: 'POST', body: fd });
      const json = (await res.json()) as {
        error?: string;
        login?: string;
        tempPassword?: string;
        emailPreview?: string;
        email?: string;
      };
      if (!res.ok) {
        setError(json.error || 'Xodimni qo‘shishda xatolik');
        return;
      }

      setCreatedInfo({
        fullName: [lastName, firstName, middleName].filter(Boolean).join(' '),
        login: json.login || '',
        tempPassword: json.tempPassword || customPassword.trim(),
        emailPreview: json.emailPreview || '',
        email: json.email || email.trim(),
      });
      setCustomPassword('');
      setFirstName('');
      setLastName('');
      setMiddleName('');
      setJshshir('');
      setEmail('');
      setContractFile(null);
      setMedicalFile(null);
      await loadContext();
    } catch {
      setError('Server bilan aloqa xatosi');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-medium text-gray-500">
          Kadrlar boshqaruvi / Registratsiya ofisi /{' '}
          <span className="font-bold text-[#185FA5]">Yangi xodimni ro‘yxatdan o‘tkazish</span>
        </div>
        <Link
          href="/settings"
          className="inline-flex items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Xodimlar ro‘yxati va sozlamalar
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}

      {createdInfo && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
          <div className="flex items-center gap-2 text-base font-bold text-emerald-900">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            {createdInfo.fullName} tizimga qo‘shildi!
          </div>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-xs">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold text-gray-600">
                <Mail className="h-4 w-4 text-[#185FA5]" />
                Email xabarnoma ({createdInfo.email})
              </div>
              <div className="whitespace-pre-line rounded-xl bg-blue-50 p-3 text-xs leading-relaxed text-gray-900">
                {createdInfo.emailPreview ||
                  `Login: ${createdInfo.login}, Parol: ${createdInfo.tempPassword}`}
              </div>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white p-4 text-xs shadow-xs">
              <div className="font-bold text-gray-900">Birinchi kirish ma’lumotlari</div>
              <div className="mt-2 space-y-1 text-gray-700">
                <div>
                  Login: <span className="rounded bg-gray-100 px-2 py-0.5 font-mono font-bold">{createdInfo.login}</span>
                </div>
                <div>
                  Vaqtinchalik parol:{' '}
                  <span className="rounded bg-amber-100 px-2 py-0.5 font-mono font-bold text-amber-900">
                    {createdInfo.tempPassword}
                  </span>
                </div>
                <div className="pt-1 text-gray-500">
                  Xodim `/login` sahifasidan kirganda birinchi marta parolini yangilashga yo‘naltiriladi.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid gap-5 lg:grid-cols-2">
          {/* 1. Personal Info */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center gap-2 border-b border-gray-100 pb-3 text-base font-bold text-[#0F3D6E]">
              <User className="h-5 w-5" />
              1. Xodimning shaxsiy ma’lumotlari
            </div>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">Familiyasi *</label>
                <input
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Alimov"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">Ismi *</label>
                <input
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Farrux"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">Otasining ismi</label>
                <input
                  value={middleName}
                  onChange={(e) => setMiddleName(e.target.value)}
                  placeholder="Sirojiddinovich"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <InternationalPhoneInput
                id="hr-phone"
                label="Telefon raqam *"
                required
                value={phone}
                country={phoneCountry}
                onCountryChange={(c) => {
                  setPhoneCountry(c);
                  setPhoneRejectErr('');
                }}
                onChange={(e164, c) => {
                  setPhone(e164);
                  setPhoneCountry(c);
                  setPhoneRejectErr('');
                }}
                onRejectInput={(msg) => setPhoneRejectErr(msg)}
                error={phoneRejectErr || validateInternationalPhone(phone, phoneCountry, true).error}
                touched={Boolean(phoneRejectErr || phone.length > 0)}
              />
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">JShShIR (PINFL) *</label>
                <input
                  required
                  value={jshshir}
                  onChange={(e) => setJshshir(e.target.value)}
                  placeholder="31204951234567"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">Elektron pochta (Email)</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="farrux.alimov@suthaccp.uz"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          {/* 2. Role & Position */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center gap-2 border-b border-gray-100 pb-3 text-base font-bold text-[#0F3D6E]">
              <Briefcase className="h-5 w-5" />
              2. Lavozim va Tizimdagi Roli
            </div>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  Tizimdagi rol (Ruxsatlar guruhi) *
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm font-semibold"
                >
                  {ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-[#185FA5]">{roleMeta.note}</p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">Lavozimi *</label>
                <select
                  value={positionTitle}
                  onChange={(e) => setPositionTitle(e.target.value)}
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                >
                  {POSITION_OPTIONS.map((pos) => (
                    <option key={pos} value={pos}>
                      {pos}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  Biriktirilgan sex va liniya *
                </label>
                <select
                  value={lineId}
                  onChange={(e) => setLineId(e.target.value)}
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                >
                  <option value="">Barcha liniyalar (cheklovsiz)</option>
                  {lines.map((ln) => (
                    <option key={ln.id} value={ln.id}>
                      {ln.code} — {ln.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">Smena / Ish tartibi *</label>
                <select
                  value={shiftName}
                  onChange={(e) => setShiftName(e.target.value)}
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                >
                  <option value="1-smena (Ertalabki)">1-smena (Ertalabki)</option>
                  <option value="2-smena (Kunduzgi)">2-smena (Kunduzgi)</option>
                  <option value="3-smena (Tungi)">3-smena (Tungi)</option>
                  <option value="Kunduzgi (5/2)">Kunduzgi (5/2)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">Ishga kirgan sana *</label>
                <input
                  type="date"
                  required
                  value={hiredDate}
                  onChange={(e) => setHiredDate(e.target.value)}
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          {/* 3. Documents */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center gap-2 border-b border-gray-100 pb-3 text-base font-bold text-[#0F3D6E]">
              <FileText className="h-5 w-5" />
              3. Hujjatlar va Qo‘shimcha ma’lumotlar
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  Mehnat shartnomasi / Buyruq (PDF, JPG)
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-gray-300 bg-gray-50 px-3.5 py-3 text-xs hover:bg-blue-50">
                  <span className="font-medium text-gray-700">
                    {contractFile ? `📄 ${contractFile.name}` : 'Buyruq / shartnoma faylini tanlang...'}
                  </span>
                  {contractFile && (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-800">
                      Yuklandi ✓
                    </span>
                  )}
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    className="hidden"
                    onChange={(e) => setContractFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  Tibbiy ma’lumotnoma (Sanitariya daftarchasi)
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-gray-300 bg-gray-50 px-3.5 py-3 text-xs hover:bg-blue-50">
                  <span className="font-medium text-gray-700">
                    {medicalFile ? `📄 ${medicalFile.name}` : 'Sanitariya daftarchasini tanlang...'}
                  </span>
                  {medicalFile && (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-800">
                      Yuklandi ✓
                    </span>
                  )}
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    className="hidden"
                    onChange={(e) => setMedicalFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
            </div>
          </div>

          {/* 4. Notification & First login */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center gap-2 border-b border-gray-100 pb-3 text-base font-bold text-[#0F3D6E]">
              <Mail className="h-5 w-5" />
              4. Kirish va xabardor qilish sozlamalari
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  Boshlang‘ich parol (ixtiyoriy — bo‘sh qolsa avtomatik yaratiladi)
                </label>
                <input
                  type="text"
                  minLength={8}
                  value={customPassword}
                  onChange={(e) => setCustomPassword(e.target.value)}
                  placeholder="Masalan: Haccp2026! (bo‘sh qolsa avtomatik)"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm font-mono"
                />
              </div>

              <label className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm">
                <input
                  type="checkbox"
                  checked={sendEmail}
                  onChange={(e) => setSendEmail(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#185FA5]"
                />
                <span className="font-medium text-gray-800">
                  Ro‘yxatga olingandan so‘ng login va parolni Email orqali xodimga yuborish
                </span>
              </label>

              {sendEmail && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs leading-relaxed text-gray-800">
                  <strong>Email matni namuna:</strong> «Assalomu alaykum, {fullNamePreview}! Siz &apos;{user.tenantName}&apos;
                  tizimiga {role} sifatida qo‘shildingiz. Login: {loginPreview}_..., Parol: {customPassword.trim() ? '(kiritilgan)' : '(avtomatik)'}.»
                </div>
              )}

              <label className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm">
                <input
                  type="checkbox"
                  checked={mustChangePassword}
                  onChange={(e) => setMustChangePassword(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#185FA5]"
                />
                <span className="font-medium text-gray-800">
                  Birinchi marta tizimga kirganda parolni majburiy o‘zgartirish
                </span>
              </label>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-gray-200 pt-4">
          <Link
            href="/settings"
            className="rounded-xl border border-gray-300 bg-white px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            Bekor qilish
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="gradient-bg inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold text-white shadow-sm disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Saqlanmoqda...' : 'Xodimni qo‘shish va Email yuborish'}
          </button>
        </div>
      </form>

      {emailHistory.length > 0 && (
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-gray-900">
            <UserPlus className="h-4 w-4 text-[#185FA5]" />
            Yuborilgan Email xabarlar jurnali
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {emailHistory.slice(0, 6).map((s) => (
              <div key={s.id} className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs">
                <div className="flex items-center justify-between font-bold text-gray-900">
                  <span>
                    {s.recipient_name} ({s.recipient_email || '—'})
                  </span>
                  <span className="text-[11px] font-normal text-gray-500">
                    {new Date(s.created_at).toLocaleString('uz-UZ')}
                  </span>
                </div>
                {s.subject && <div className="mt-1 font-semibold text-gray-800">{s.subject}</div>}
                <p className="mt-1 whitespace-pre-line text-gray-700">{s.message_body}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function HrOnboardingPage() {
  return (
    <AppShell
      title="Yangi xodimni ro‘yxatga olish va tizimga qo‘shish"
      subtitle="Registratsiya ofisi / Kadrlar bo‘limi: xodim ma’lumotlari, roli, hujjatlari va Email kirish"
      permission="users.create"
    >
      {(user) => <HrOnboardingContent user={user} />}
    </AppShell>
  );
}
