'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldCheck, KeyRound, ArrowLeft, Phone, User, Eye, EyeOff } from 'lucide-react';
import type { CountryCode } from 'libphonenumber-js';
import { InternationalPhoneInput } from '@/components/form/InternationalPhoneInput';
import { validateInternationalPhone } from '@/lib/validation/enterprise';
import { useAuth } from '@/context/AuthContext';
import { getDashboardPathForRole } from '@/modules/auth/rbac';

const DEMO_ACCOUNTS = [
  { label: 'HACCP menejeri (Sog‘lom Sut)', login: 'haccp1', role: 'HACCP_MANAGER' },
  { label: 'Korxona rahbari (DIRECTOR)', login: 'rahbar1', role: 'DIRECTOR' },
  { label: 'Operator (Mobil nazorat)', login: 'operator1', role: 'OPERATOR' },
  { label: 'Korxona administratori (COMPANY_ADMIN)', login: 'admin1', role: 'COMPANY_ADMIN' },
  { label: 'Laboratoriya xodimi (LAB_STAFF)', login: 'lab1', role: 'LAB_STAFF' },
  { label: 'Auditor (Faqat o‘qish)', login: 'auditor1', role: 'AUDITOR' },
  { label: '2-korxona: Buxoro Baraka Sut', login: 'haccp2', role: 'HACCP_MANAGER' },
  { label: 'Platforma admin (SUPER_ADMIN, 2FA: 202600)', login: 'platform_admin', role: 'SUPER_ADMIN', mfa: '202600' },
];

function getPasswordStrength(pw: string): { label: string; pct: number; color: string } {
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score >= 4) return { label: 'Kuchli', pct: 100, color: 'bg-emerald-500 text-emerald-700' };
  if (score >= 2) return { label: 'O‘rtacha', pct: 60, color: 'bg-amber-500 text-amber-700' };
  return { label: 'Kuchsiz', pct: 25, color: 'bg-rose-500 text-rose-700' };
}

export default function LoginPage() {
  const router = useRouter();
  const { refreshAuth } = useAuth();
  const [loginMode, setLoginMode] = useState<'credentials' | 'phone'>('credentials');
  const [loginOrEmail, setLoginOrEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>('UZ');
  const [phoneRejectErr, setPhoneRejectErr] = useState('');
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showReset, setShowReset] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetMsg, setResetMsg] = useState('');

  // First-time login forced password change screen
  const [firstLoginMode, setFirstLoginMode] = useState(false);
  const [firstLoginUser, setFirstLoginUser] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptRules, setAcceptRules] = useState(true);

  async function redirectAfterLogin(dashboardPath?: string, role?: string) {
    await refreshAuth();
    router.replace(dashboardPath || getDashboardPathForRole(role || ''));
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (loginMode === 'phone') {
      setPhoneTouched(true);
      const pCheck = validateInternationalPhone(phone, phoneCountry, true);
      if (!pCheck.valid) {
        setError(pCheck.error || 'Telefon raqamini to‘g‘ri kiriting.');
        return;
      }
      if (!loginOrEmail.trim()) {
        setError('Xavfsizlik uchun telefon raqamingizga biriktirilgan loginingizni ham kiriting.');
        return;
      }
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          loginOrEmail,
          phone: loginMode === 'phone' ? phone : undefined,
          phoneCountry: loginMode === 'phone' ? phoneCountry : undefined,
          password,
          mfaCode: mfaRequired ? mfaCode : mfaCode || undefined,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        mfaRequired?: boolean;
        mustChangePassword?: boolean;
        login?: string;
        error?: string;
        dashboardPath?: string;
        user?: { role: string };
      };
      if (!res.ok) {
        setError(json.error || 'Kirishda xatolik');
        return;
      }
      if (json.mfaRequired) {
        setMfaRequired(true);
        return;
      }
      if (json.mustChangePassword) {
        setFirstLoginMode(true);
        setFirstLoginUser(json.login || loginOrEmail.trim());
        setTempPassword(password);
        return;
      }
      if (json.ok) {
        await redirectAfterLogin(json.dashboardPath, json.user?.role);
      }
    } catch {
      setError('Server bilan aloqa xatosi');
    } finally {
      setLoading(false);
    }
  }

  async function handleFirstPasswordUpdate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('Yangi parol va tasdiqlash paroli mos kelmadi');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          loginOrEmail: firstLoginUser,
          temporaryPassword: tempPassword,
          newPassword,
          acceptRules,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        dashboardPath?: string;
        user?: { role: string };
      };
      if (!res.ok) {
        setError(json.error || 'Parolni yangilashda xatolik');
        return;
      }
      if (json.ok) {
        await redirectAfterLogin(json.dashboardPath, json.user?.role);
      }
    } catch {
      setError('Server bilan aloqa xatosi');
    } finally {
      setLoading(false);
    }
  }

  async function handleResetRequest(e: React.FormEvent) {
    e.preventDefault();
    setResetMsg('');
    const res = await fetch('/api/auth/reset-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: resetEmail }),
    });
    const json = (await res.json()) as { message?: string; error?: string };
    setResetMsg(json.message || json.error || '');
  }

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-8">
      <div className="mx-auto max-w-4xl">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#185FA5] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Bosh sahifa
        </Link>

        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          {/* Single Role-Agnostic Login Card */}
          <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-xs sm:p-8">
            <div className="flex items-center gap-3">
              <div className="gradient-bg flex h-10 w-10 items-center justify-center rounded-xl text-white">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-gray-900">
                  {firstLoginMode ? 'Birinchi kirish: Parolni o‘zgartirish' : 'Tizimga kirish'}
                </h1>
                <p className="text-xs text-gray-500">
                  {firstLoginMode
                    ? 'Xavfsizlik talabi: Email orqali olingan vaqtinchalik parolni yangisiga almashtiring.'
                    : 'Shaxsiy login va parolingizni kiriting'}
                </p>
              </div>
            </div>

            {error && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-medium text-rose-800">
                {error}
              </div>
            )}

            {firstLoginMode ? (
              <form onSubmit={handleFirstPasswordUpdate} className="mt-6 space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-gray-600">Login (o‘zgarmas)</label>
                  <input
                    type="text"
                    disabled
                    value={firstLoginUser}
                    className="w-full rounded-xl border border-gray-200 bg-gray-100 px-3.5 py-2.5 text-sm font-mono font-semibold text-gray-700"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-gray-700">
                    Vaqtinchalik parol (Email dagi) *
                  </label>
                  <input
                    type="password"
                    required
                    value={tempPassword}
                    onChange={(e) => setTempPassword(e.target.value)}
                    className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-gray-700">Yangi xavfsiz parol *</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Kamida 8 ta belgi (harf, raqam, belgi)"
                    className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm"
                  />
                  {newPassword && (() => {
                    const strength = getPasswordStrength(newPassword);
                    return (
                      <div className="mt-2">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200">
                          <div
                            className={`h-full ${strength.color.split(' ')[0]}`}
                            style={{ width: `${strength.pct}%` }}
                          />
                        </div>
                        <div className={`mt-1 text-right text-xs font-bold ${strength.color.split(' ')[1]}`}>
                          {strength.label}
                        </div>
                      </div>
                    );
                  })()}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-gray-700">
                    Yangi parolni tasdiqlang *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-gray-700">
                  <input
                    type="checkbox"
                    checked={acceptRules}
                    onChange={(e) => setAcceptRules(e.target.checked)}
                    className="h-4 w-4 accent-[#185FA5]"
                  />
                  Tizim qoidalari va HACCP yo‘riqnomalarini qabul qilaman
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFirstLoginMode(false);
                      setError('');
                    }}
                    className="rounded-xl border border-gray-300 px-4 py-2.5 text-xs font-semibold text-gray-700"
                  >
                    Orqaga
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="gradient-bg flex-1 rounded-xl px-4 py-2.5 text-sm font-bold text-white shadow-xs disabled:opacity-60"
                  >
                    {loading ? 'Yangilanmoqda...' : 'Parolni yangilash va tizimga kirish'}
                  </button>
                </div>
              </form>
            ) : (
            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-gray-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode('credentials');
                    setError('');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all duration-200 ${
                    loginMode === 'credentials'
                      ? 'bg-white text-[#0F3D6E] shadow-xs'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <User className="h-3.5 w-3.5" />
                  Login / Email
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode('phone');
                    setError('');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all duration-200 ${
                    loginMode === 'phone'
                      ? 'bg-white text-[#0F3D6E] shadow-xs'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <Phone className="h-3.5 w-3.5" />
                  Telefon + Login
                </button>
              </div>

              {loginMode === 'phone' && (
                <InternationalPhoneInput
                  id="login-phone"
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
                  onRejectInput={(msg) => {
                    setPhoneTouched(true);
                    setPhoneRejectErr(msg);
                  }}
                  onBlur={() => setPhoneTouched(true)}
                  touched={phoneTouched}
                  error={
                    phoneRejectErr ||
                    (phoneTouched
                      ? validateInternationalPhone(phone, phoneCountry, true).error
                      : undefined)
                  }
                />
              )}

              <div>
                <label className="mb-1 block text-sm font-semibold text-gray-700">
                  {loginMode === 'phone' ? 'Shaxsiy Login *' : 'Login yoki Email'}
                </label>
                <input
                  id="login-identifier"
                  type="text"
                  required
                  value={loginOrEmail}
                  onChange={(e) => setLoginOrEmail(e.target.value)}
                  placeholder="haccp1"
                  className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm focus:border-[#185FA5] focus:outline-none"
                />
                {loginMode === 'phone' && (
                  <p className="mt-1 text-[11px] text-gray-500">
                    Xavfsizlik uchun telefon raqamingizga biriktirilgan shaxsiy loginingiz ham tekshiriladi.
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-sm font-semibold text-gray-700">Parol</label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 pr-10 text-sm focus:border-[#185FA5] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label="Parolni ko‘rsatish"
                    className="absolute right-2.5 top-2.5 rounded p-0.5 text-gray-400 hover:text-gray-600"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {mfaRequired && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-3.5">
                  <label className="mb-1 block text-sm font-semibold text-[#042C53]">
                    Ikki bosqichli tasdiqlash kodi (2FA)
                  </label>
                  <input
                    type="text"
                    required
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="202600"
                    className="w-full rounded-xl border border-blue-300 bg-white px-3.5 py-2 text-sm"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="gradient-bg w-full rounded-xl px-4 py-3 text-sm font-bold text-white shadow-xs hover:opacity-95 disabled:opacity-60"
              >
                {loading ? 'Tekshirilmoqda...' : 'Kirish'}
              </button>
            </form>
            )}

            <div className="mt-4 flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => setShowReset((v) => !v)}
                className="font-semibold text-[#185FA5] hover:underline"
              >
                Parolni unutdingizmi?
              </button>
              <Link href="/register" className="font-semibold text-gray-600 hover:underline">
                Yangi korxona ulash
              </Link>
            </div>

            {showReset && (
              <form onSubmit={handleResetRequest} className="mt-4 space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-3.5">
                <div className="text-xs font-semibold text-gray-700">Parolni tiklash so‘rovi</div>
                <input
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="Email manzilingiz"
                  className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-gray-800 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  So‘rov yuborish
                </button>
                {resetMsg && <p className="text-xs text-emerald-700">{resetMsg}</p>}
              </form>
            )}

            <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-xs text-[#042C53]">
              Tizim sizning rolingiz va korxona kontekstingizni server sessiyasi orqali avtomatik aniqlab, tegishli ishchi kabinetga yo‘naltiradi.
            </div>
          </div>

          {/* Demo Accounts Quick-Fill Panel */}
          <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2 text-sm font-bold text-gray-900">
              <KeyRound className="h-4 w-4 text-[#185FA5]" />
              Demo korxonalar va lavozimlar (Parol: <code className="rounded bg-gray-100 px-1.5 py-0.5">Haccp2026!</code>)
            </div>
            <p className="mt-1 text-xs text-gray-500">
              Sinov uchun istalgan lavozimni bosing — login va parol maydonlari avtomatik to‘ldiriladi:
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.login}
                  type="button"
                  onClick={() => {
                    setLoginOrEmail(acc.login);
                    setPhone('+998901234567');
                    setPhoneCountry('UZ');
                    setPassword('Haccp2026!');
                    setMfaRequired(Boolean(acc.mfa));
                    setMfaCode(acc.mfa || '');
                    setError('');
                  }}
                  className="card-hover rounded-xl border border-gray-200 bg-gray-50 p-2.5 text-left transition hover:border-blue-400 hover:bg-blue-50/50"
                >
                  <div className="text-xs font-bold text-gray-800">{acc.label}</div>
                  <div className="mt-0.5 text-[11px] text-gray-500">
                    Login: <span className="font-mono font-semibold text-[#185FA5]">{acc.login}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
