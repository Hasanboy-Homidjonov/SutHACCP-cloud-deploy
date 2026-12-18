'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import {
  ArrowLeft,
  Factory,
  Building2,
  UserCheck,
  ShieldCheck,
  Mail,
  FileCheck2,
  CheckCircle2,
  Send,
} from 'lucide-react';
import type { CountryCode } from 'libphonenumber-js';
import { StirInput } from '@/components/form/StirInput';
import { InternationalPhoneInput } from '@/components/form/InternationalPhoneInput';
import {
  validateCompanyName,
  validateDesiredLogin,
  validateEmail,
  validateInternationalPhone,
  validatePersonName,
  validateRegistrationPassword,
  validateStirCode,
} from '@/lib/validation/enterprise';

const DAIRY_PRODUCTS = ['Ichimlik suti', 'Qatiq', 'Kefir', 'Yogurt', 'Tvorog', 'Smetana'];
const REGIONS = [
  'Toshkent viloyati',
  'Toshkent shahri',
  'Farg‘ona viloyati',
  'Andijon viloyati',
  'Namangan viloyati',
  'Samarqand viloyati',
  'Buxoro viloyati',
  'Xorazm viloyati',
  'Qashqadaryo viloyati',
  'Surxondaryo viloyati',
  'Navoiy viloyati',
  'Jizzax viloyati',
  'Sirdaryo viloyati',
  'Qoraqalpog‘iston Respublikasi',
];

function EnterpriseOnboardingForm() {
  const [name, setName] = useState('');
  const [stirCode, setStirCode] = useState('');
  const [ownershipType, setOwnershipType] = useState('MChJ');
  const [region, setRegion] = useState('Toshkent viloyati');
  const [district, setDistrict] = useState('Zangiota tumani');
  const [legalAddress, setLegalAddress] = useState('');
  const [certFile, setCertFile] = useState<File | null>(null);

  const [products, setProducts] = useState<string[]>(['Ichimlik suti', 'Qatiq', 'Kefir', 'Yogurt', 'Tvorog']);
  const [dailyCapacity, setDailyCapacity] = useState('15 tonna / kun');
  const [plannedLinesInfo, setPlannedLinesInfo] = useState('2 ta liniya, 3 ta sex (L1-SUT, L2-FERMENT)');
  const [plannedIotCount, setPlannedIotCount] = useState('8-10 ta sensor');

  const [adminFullName, setAdminFullName] = useState('');
  const [adminPosition, setAdminPosition] = useState('Korxona direktori / HACCP rahbari');
  const [phone, setPhone] = useState('');
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>('UZ');
  const [stirRejectErr, setStirRejectErr] = useState('');
  const [phoneRejectErr, setPhoneRejectErr] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminLogin, setAdminLogin] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminRole, setAdminRole] = useState<'COMPANY_ADMIN' | 'DIRECTOR' | 'HACCP_MANAGER'>('COMPANY_ADMIN');

  const [sendEmail, setSendEmail] = useState(true);
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [smtpConfigured, setSmtpConfigured] = useState<boolean | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdResult, setCreatedResult] = useState<{
    adminLogin: string;
    tempPassword: string;
    emailPreview: string;
    emailDeliveryStatus?: string;
    emailDeliveryError?: string;
    tenantName: string;
    adminEmail: string;
  } | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    fetch('/api/platform/tenants', { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { smtpConfigured?: boolean } | null) => {
        if (d && typeof d.smtpConfigured === 'boolean') {
          setSmtpConfigured(d.smtpConfigured);
        }
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, []);

  function toggleProduct(item: string) {
    setProducts((prev) => (prev.includes(item) ? prev.filter((p) => p !== item) : [...prev, item]));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setCreatedResult(null);
    const cCheck = validateCompanyName(name);
    if (!cCheck.valid) {
      setError(cCheck.error || 'Korxonaning yuridik nomini to‘g‘ri kiriting.');
      return;
    }
    const sCheck = validateStirCode(stirCode);
    if (!sCheck.valid) {
      setError(sCheck.error || 'STIR aniq 9 xonali bo‘lishi kerak.');
      return;
    }
    if (products.length === 0) {
      setError('Kamida bitta sut mahsuloti turini tanlang.');
      return;
    }
    const pNameCheck = validatePersonName(adminFullName);
    if (!pNameCheck.valid) {
      setError(pNameCheck.error || 'Mas’ul shaxsning ism-familiyasini kiriting.');
      return;
    }
    const phCheck = validateInternationalPhone(phone, phoneCountry, true);
    if (!phCheck.valid) {
      setError(phCheck.error || 'Telefon raqamini to‘liq kiriting.');
      return;
    }
    const emCheck = validateEmail(adminEmail, true);
    if (!emCheck.valid) {
      setError(emCheck.error || 'To‘g‘ri elektron pochta manzilini kiriting.');
      return;
    }
    if (adminLogin.trim()) {
      const lCheck = validateDesiredLogin(adminLogin);
      if (!lCheck.valid) {
        setError(lCheck.error || 'Admin loginini to‘g‘ri kiriting.');
        return;
      }
    }
    if (adminPassword) {
      const pwCheck = validateRegistrationPassword(adminPassword);
      if (!pwCheck.valid) {
        setError(pwCheck.error || 'Parol talabga mos emas.');
        return;
      }
    }
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.set('name', cCheck.sanitized);
      fd.set('stirCode', sCheck.sanitized);
      fd.set('ownershipType', ownershipType);
      fd.set('region', region);
      fd.set('district', district);
      fd.set('legalAddress', legalAddress);
      fd.set('dailyCapacity', dailyCapacity);
      fd.set('plannedLinesInfo', plannedLinesInfo);
      fd.set('plannedIotCount', plannedIotCount);
      fd.set('products', JSON.stringify(products));
      fd.set('phone', phCheck.sanitized);
      fd.set('adminEmail', emCheck.sanitized);
      if (adminLogin.trim()) fd.set('adminLogin', adminLogin.trim());
      if (adminPassword) fd.set('adminPassword', adminPassword);
      fd.set('adminFullName', pNameCheck.sanitized);
      fd.set('adminPosition', adminPosition);
      fd.set('adminRole', adminRole);
      fd.set('sendEmail', String(sendEmail));
      fd.set('mustChangePassword', String(mustChangePassword));
      if (certFile) fd.set('certificateFile', certFile);

      const res = await fetch('/api/platform/tenants', { method: 'POST', body: fd });
      const json = (await res.json()) as {
        error?: string;
        adminLogin?: string;
        tempPassword?: string;
        emailPreview?: string;
        emailDeliveryStatus?: string;
        emailDeliveryError?: string;
      };
      if (!res.ok) {
        setError(json.error || 'Korxonani ro‘yxatga olishda xatolik');
        return;
      }

      setCreatedResult({
        adminLogin: json.adminLogin || '',
        tempPassword: json.tempPassword || '',
        emailPreview: json.emailPreview || '',
        emailDeliveryStatus: json.emailDeliveryStatus,
        emailDeliveryError: json.emailDeliveryError,
        tenantName: name,
        adminEmail: emCheck.sanitized,
      });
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
          Platforma boshqaruvi / Korxonalar / <span className="font-bold text-[#185FA5]">Yangi korxona qo‘shish</span>
        </div>
        <Link
          href="/settings"
          className="inline-flex items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Sozlamalar va reyestrga qaytish
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}

      {createdResult && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950">
          <div className="flex items-center gap-2 text-base font-bold text-emerald-900">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            Korxona muvaffaqiyatli qo‘shildi va faollashtirildi!
          </div>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-emerald-200 bg-white p-4 text-sm">
              <div className="font-bold text-gray-900">{createdResult.tenantName}</div>
              <div className="mt-2 space-y-1 text-gray-700">
                <div>
                  Login: <span className="rounded bg-gray-100 px-2 py-0.5 font-mono font-bold">{createdResult.adminLogin}</span>
                </div>
                <div>
                  Vaqtinchalik parol:{' '}
                  <span className="rounded bg-amber-100 px-2 py-0.5 font-mono font-bold text-amber-900">
                    {createdResult.tempPassword}
                  </span>
                </div>
                <div>
                  Qabul qiluvchi Email: <strong>{createdResult.adminEmail}</strong>
                </div>
                {createdResult.emailDeliveryStatus && (
                  <div className="pt-1 text-xs">
                    Yetkazish holati:{' '}
                    <span
                      className={`rounded px-2 py-0.5 font-semibold ${
                        createdResult.emailDeliveryStatus === 'SENT_SMTP'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {createdResult.emailDeliveryStatus === 'SENT_SMTP'
                        ? 'Haqiqiy pochtaga yuborildi (SMTP)'
                        : 'Email jurnaliga yozildi (SMTP ulanmagan)'}
                    </span>
                    {createdResult.emailDeliveryError && (
                      <span className="ml-2 text-rose-700">{createdResult.emailDeliveryError}</span>
                    )}
                  </div>
                )}
              </div>
            </div>
            {createdResult.emailPreview && (
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-gray-800">
                <div className="mb-1.5 flex items-center gap-1.5 font-bold text-[#0F3D6E]">
                  <Mail className="h-4 w-4" />
                  Yuborilgan Email xabarnoma (SutHACCP):
                </div>
                <div className="whitespace-pre-line rounded-lg bg-white p-3 font-medium leading-relaxed text-gray-900 shadow-xs">
                  {createdResult.emailPreview}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid gap-5 lg:grid-cols-2">
          {/* 1. Legal & Location */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center gap-2 border-b border-gray-100 pb-3 text-base font-bold text-[#0F3D6E]">
              <Building2 className="h-5 w-5" />
              1. Korxona yuridik va joylashuv ma’lumotlari
            </div>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-gray-700">Korxona yuridik nomi *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Masalan: Hasanboyning korxonasi MChJ"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <StirInput
                id="ent-stir"
                label="STIR (INN) *"
                required
                value={stirCode}
                onChange={(val) => {
                  setStirCode(val);
                  setStirRejectErr('');
                }}
                onRejectInput={(msg) => setStirRejectErr(msg)}
                error={stirRejectErr || validateStirCode(stirCode).error}
                touched={Boolean(stirRejectErr || stirCode.length > 0)}
              />
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">Mulkchilik shakli *</label>
                <select
                  value={ownershipType}
                  onChange={(e) => setOwnershipType(e.target.value)}
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                >
                  <option value="MChJ">MChJ</option>
                  <option value="AJ">AJ</option>
                  <option value="XK">XK</option>
                  <option value="QK">QK</option>
                  <option value="YaTT">YaTT / Fermer</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">Hudud (Viloyat) *</label>
                <select
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                >
                  {REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">Tuman / Shahar *</label>
                <input
                  required
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder="Zangiota tumani"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  Yuridik va ishlab chiqarish manzili *
                </label>
                <input
                  required
                  value={legalAddress}
                  onChange={(e) => setLegalAddress(e.target.value)}
                  placeholder="Mustaqillik ko‘chasi, 42-uy"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  Davlat ro‘yxatidan o‘tganlik guvohnomasi (PDF, JPG)
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-gray-300 bg-gray-50 px-3.5 py-2.5 text-xs hover:bg-blue-50">
                  <span className="flex items-center gap-2 font-medium text-gray-700">
                    <FileCheck2 className="h-4 w-4 text-[#185FA5]" />
                    {certFile ? certFile.name : 'Guvohnoma faylini tanlang (PDF/JPG)...'}
                  </span>
                  {certFile && (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-800">
                      Tanlandi ✓
                    </span>
                  )}
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    className="hidden"
                    onChange={(e) => setCertFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
            </div>
          </div>

          {/* 2. Production & HACCP parameters */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center gap-2 border-b border-gray-100 pb-3 text-base font-bold text-[#0F3D6E]">
              <Factory className="h-5 w-5" />
              2. Ishlab chiqarish va HACCP parametrlari
            </div>
            <div className="space-y-4">
              <div>
                <label className="mb-2 block text-xs font-semibold text-gray-700">
                  Ishlab chiqariladigan mahsulotlar *
                </label>
                <div className="flex flex-wrap gap-2">
                  {DAIRY_PRODUCTS.map((item) => {
                    const selected = products.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleProduct(item)}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                          selected
                            ? 'bg-[#185FA5] text-white shadow-xs'
                            : 'border border-gray-300 bg-gray-50 text-gray-700 hover:bg-gray-100'
                        }`}
                      >
                        {selected ? '✓ ' : '+ '}
                        {item}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  Kunlik sut qayta ishlash quvvati *
                </label>
                <input
                  required
                  value={dailyCapacity}
                  onChange={(e) => setDailyCapacity(e.target.value)}
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  Ishlab chiqarish sexlari va liniyalar soni *
                </label>
                <input
                  required
                  value={plannedLinesInfo}
                  onChange={(e) => setPlannedLinesInfo(e.target.value)}
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  IoT sensorlar rejalashtirilgan soni *
                </label>
                <input
                  required
                  value={plannedIotCount}
                  onChange={(e) => setPlannedIotCount(e.target.value)}
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          {/* 3. First Responsible Admin */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center gap-2 border-b border-gray-100 pb-3 text-base font-bold text-[#0F3D6E]">
              <UserCheck className="h-5 w-5" />
              3. Birinchi mas’ul shaxs (Korxona administratori) va Aloqa
            </div>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  F.I.Sh. (Familiya, Ism, Sharif) *
                </label>
                <input
                  required
                  value={adminFullName}
                  onChange={(e) => setAdminFullName(e.target.value)}
                  placeholder="Karimov Azizbek Hasanovich"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">Lavozimi *</label>
                <select
                  value={adminPosition}
                  onChange={(e) => setAdminPosition(e.target.value)}
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                >
                  <option value="Korxona direktori / HACCP rahbari">Korxona direktori / HACCP rahbari</option>
                  <option value="Bosh texnolog">Bosh texnolog</option>
                  <option value="Sifat nazorati bo‘limi boshlig‘i">Sifat nazorati bo‘limi boshlig‘i</option>
                  <option value="IT va tizim administratori">IT va tizim administratori</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  Tizimdagi boshlang‘ich rol *
                </label>
                <select
                  value={adminRole}
                  onChange={(e) => setAdminRole(e.target.value as typeof adminRole)}
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                >
                  <option value="COMPANY_ADMIN">Korxona administratori (COMPANY_ADMIN)</option>
                  <option value="DIRECTOR">Korxona rahbari (DIRECTOR)</option>
                  <option value="HACCP_MANAGER">HACCP menejeri (HACCP_MANAGER)</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <InternationalPhoneInput
                  id="ent-phone"
                  label="Telefon raqam (aloqa uchun) *"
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
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-gray-700">Elektron pochta (Email) *</label>
                <input
                  required
                  type="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="info@korxona.uz"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  Admin logini (ixtiyoriy)
                </label>
                <input
                  type="text"
                  value={adminLogin}
                  onChange={(e) => setAdminLogin(e.target.value)}
                  placeholder="Bo‘sh qolsa avtomatik yaratiladi"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  Boshlang‘ich parol (ixtiyoriy)
                </label>
                <input
                  type="text"
                  minLength={8}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Bo‘sh qolsa avtomatik yaratiladi"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
          </div>

          {/* 4. Access & Email notification */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center gap-2 border-b border-gray-100 pb-3 text-base font-bold text-[#0F3D6E]">
              <ShieldCheck className="h-5 w-5" />
              4. Kirish va xabardor qilish sozlamalari
            </div>
            <div className="space-y-3.5 text-sm">
              <label className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50 p-3">
                <input
                  type="checkbox"
                  checked={sendEmail}
                  onChange={(e) => setSendEmail(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#185FA5]"
                />
                <span className="font-medium text-gray-800">
                  Tasdiqlangandan so‘ng unikal login va vaqtinchalik parolni Email orqali mas’ul shaxsga yuborish
                </span>
              </label>

              <label className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50 p-3">
                <input
                  type="checkbox"
                  checked={mustChangePassword}
                  onChange={(e) => setMustChangePassword(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#185FA5]"
                />
                <span className="font-medium text-gray-800">
                  Birinchi kirishda parolni majburiy o‘zgartirishni talab qilish
                </span>
              </label>

              <div
                className={`rounded-xl border p-3 text-xs ${
                  smtpConfigured === false
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-blue-200 bg-blue-50 text-[#0F3D6E]'
                }`}
              >
                <strong>Email yetkazish holati:</strong>{' '}
                {smtpConfigured === true
                  ? 'SMTP pochta serveri ulangan — xabar to‘g‘ridan-to‘g‘ri ko‘rsatilgan Email manziliga yuboriladi.'
                  : smtpConfigured === false
                    ? 'SMTP sozlanmagan (.env.local da SMTP_HOST/SMTP_USER/SMTP_PASS kiritilmagan). Xabar tizimdagi Email jurnaliga yoziladi.'
                    : 'Korxona yaratilgach, ko‘rsatilgan Email manziliga kirish ma’lumotlari yuboriladi va boshlang‘ich L1-SUT hamda L2-FERMENT liniyalari ochiladi.'}
              </div>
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
            {submitting ? 'Yaratilmoqda...' : 'Korxonani qo‘shish va Email yuborish'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function NewEnterprisePage() {
  return (
    <AppShell
      title="Yangi korxonani ro‘yxatdan o‘tkazish va platformaga qo‘shish"
      subtitle="Korxonaning to‘liq yuridik, texnologik va aloqa ma’lumotlarini kiriting"
      roles={['SUPER_ADMIN']}
    >
      {() => <EnterpriseOnboardingForm />}
    </AppShell>
  );
}
