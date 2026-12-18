'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  Building2,
  Loader2,
  AlertCircle,
  Send,
  RefreshCw,
  Eye,
  EyeOff,
  Lock,
} from 'lucide-react';
import type { CountryCode } from 'libphonenumber-js';
import { StirInput } from '@/components/form/StirInput';
import { InternationalPhoneInput } from '@/components/form/InternationalPhoneInput';
import { ValidatedInput, ValidatedTextarea } from '@/components/form/ValidatedInput';
import {
  REGISTRATION_SUCCESS_MESSAGE,
  validateCompanyName,
  validateDesiredLogin,
  validateEmail,
  validateInternationalPhone,
  validateNotes,
  validatePersonName,
  validateRegistrationPassword,
  validateStirCode,
} from '@/lib/validation/enterprise';

type FieldKey =
  | 'companyName'
  | 'stirCode'
  | 'contactPhone'
  | 'contactName'
  | 'contactEmail'
  | 'desiredLogin'
  | 'password'
  | 'confirmPassword'
  | 'notes';

interface TelegramSessionInfo {
  enabled: boolean;
  botUsername: string;
  sessionCode: string;
  startUrl: string;
}

export default function RegisterRequestPage() {
  const [companyName, setCompanyName] = useState('');
  const [stirCode, setStirCode] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactCountry, setContactCountry] = useState<CountryCode>('UZ');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [desiredLogin, setDesiredLogin] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [notes, setNotes] = useState('');

  // Login uniqueness live check state
  const [loginCheckState, setLoginCheckState] = useState<{
    checkedLogin: string;
    checking: boolean;
    available: boolean | null;
    error?: string;
  }>({ checkedLogin: '', checking: false, available: null });

  // Telegram bot /start session state
  const [tgSession, setTgSession] = useState<TelegramSessionInfo | null>(null);
  const [tgVerified, setTgVerified] = useState(false);
  const [tgUsername, setTgUsername] = useState('');
  const [tgLang, setTgLang] = useState<'uz' | 'ru' | 'en'>('uz');
  const [tgChecking, setTgChecking] = useState(false);
  const [tgError, setTgError] = useState('');

  const [touched, setTouched] = useState<Record<FieldKey, boolean>>({
    companyName: false,
    stirCode: false,
    contactPhone: false,
    contactName: false,
    contactEmail: false,
    desiredLogin: false,
    password: false,
    confirmPassword: false,
    notes: false,
  });
  const [instantErrors, setInstantErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [serverErrors, setServerErrors] = useState<Partial<Record<FieldKey, string>>>({});

  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [formError, setFormError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const companyNameRef = useRef<HTMLInputElement | null>(null);
  const stirRef = useRef<HTMLInputElement | null>(null);
  const phoneRef = useRef<HTMLInputElement | null>(null);
  const contactNameRef = useRef<HTMLInputElement | null>(null);
  const contactEmailRef = useRef<HTMLInputElement | null>(null);
  const desiredLoginRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const confirmPasswordRef = useRef<HTMLInputElement | null>(null);
  const telegramBoxRef = useRef<HTMLDivElement | null>(null);
  const notesRef = useRef<HTMLTextAreaElement | null>(null);

  const initTelegramSession = useCallback(async () => {
    try {
      const res = await fetch('/api/public/telegram/session', { method: 'POST' });
      if (!res.ok) return;
      const j = (await res.json()) as {
        enabled?: boolean;
        botUsername?: string;
        sessionCode?: string;
        startUrl?: string;
      };
      if (j.sessionCode && j.botUsername && j.startUrl) {
        setTgSession({
          enabled: Boolean(j.enabled),
          botUsername: j.botUsername,
          sessionCode: j.sessionCode,
          startUrl: j.startUrl,
        });
        setTgVerified(false);
        setTgUsername('');
        setTgError('');
      }
    } catch {
      // ignore initial offline error
    }
  }, []);

  useEffect(() => {
    void initTelegramSession();
  }, [initTelegramSession]);

  const tgInFlightRef = useRef(false);

  const checkTelegramStatus = useCallback(
    async (manual = false, signal?: AbortSignal) => {
      if (!tgSession?.sessionCode) return;
      if (tgInFlightRef.current && !manual) return;
      tgInFlightRef.current = true;
      if (manual) setTgChecking(true);
      try {
        const res = await fetch(`/api/public/telegram/status?code=${encodeURIComponent(tgSession.sessionCode)}`, {
          cache: 'no-store',
          signal,
        });
        if (!res.ok) return;
        const j = (await res.json()) as {
          verified?: boolean;
          telegramUsername?: string;
          lang?: 'uz' | 'ru' | 'en';
        };
        if (j.verified) {
          setTgVerified(true);
          setTgUsername(j.telegramUsername || '');
          if (j.lang) setTgLang(j.lang);
          setTgError('');
        } else if (manual) {
          setTgError(
            `Hali @${tgSession.botUsername} botida Start bosilmagan. Yuqoridagi tugma orqali botga o‘tib Start bosing va qayta tekshiring.`
          );
        }
      } catch {
        if (manual) setTgError('Telegram holatini tekshirib bo‘lmadi.');
      } finally {
        tgInFlightRef.current = false;
        if (manual) setTgChecking(false);
      }
    },
    [tgSession]
  );

  // Automatic polling while waiting for verification (stops immediately once verified)
  useEffect(() => {
    if (!tgSession?.enabled || tgVerified) return;
    const ac = new AbortController();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkTelegramStatus(false, ac.signal);
      }
    }, 3500);
    return () => {
      ac.abort();
      clearInterval(timer);
    };
  }, [tgSession, tgVerified, checkTelegramStatus]);

  // Debounced live login availability check
  useEffect(() => {
    const clean = desiredLogin.trim().toLowerCase();
    const fmt = validateDesiredLogin(clean);
    if (!clean || !fmt.valid) {
      setLoginCheckState({ checkedLogin: clean, checking: false, available: null });
      return;
    }

    setLoginCheckState({ checkedLogin: clean, checking: true, available: null });
    const ac = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/public/check-login?login=${encodeURIComponent(clean)}`, {
          signal: ac.signal,
        });
        if (!res.ok) return;
        const j = (await res.json()) as { available: boolean; error?: string };
        setLoginCheckState({
          checkedLogin: clean,
          checking: false,
          available: j.available,
          error: j.error,
        });
      } catch {
        setLoginCheckState((prev) => ({ ...prev, checking: false }));
      }
    }, 350);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [desiredLogin]);

  const validation = useMemo(() => {
    const cName = validateCompanyName(companyName);
    const stir = validateStirCode(stirCode);
    const phone = validateInternationalPhone(contactPhone, contactCountry, false);
    const person = validatePersonName(contactName);
    const email = validateEmail(contactEmail, true);
    const login = validateDesiredLogin(desiredLogin);
    const pass = validateRegistrationPassword(password);
    const notesRes = validateNotes(notes);

    const fieldErrors: Partial<Record<FieldKey, string>> = {};
    if (!cName.valid && cName.error) fieldErrors.companyName = cName.error;
    if (!stir.valid && stir.error) fieldErrors.stirCode = stir.error;
    if (!phone.valid && phone.error) fieldErrors.contactPhone = phone.error;
    if (!person.valid && person.error) fieldErrors.contactName = person.error;
    if (!email.valid && email.error) fieldErrors.contactEmail = email.error;
    if (!login.valid && login.error) {
      fieldErrors.desiredLogin = login.error;
    } else if (
      loginCheckState.checkedLogin === login.sanitized &&
      loginCheckState.available === false &&
      loginCheckState.error
    ) {
      fieldErrors.desiredLogin = loginCheckState.error;
    }
    if (!pass.valid && pass.error) fieldErrors.password = pass.error;
    if (!confirmPassword) {
      fieldErrors.confirmPassword = 'Parolni tasdiqlang.';
    } else if (confirmPassword !== password) {
      fieldErrors.confirmPassword = 'Parollar bir xil emas.';
    }
    if (!notesRes.valid && notesRes.error) fieldErrors.notes = notesRes.error;

    return {
      isValid: Object.keys(fieldErrors).length === 0,
      fieldErrors,
      sanitized: {
        companyName: cName.sanitized,
        stirCode: stir.sanitized,
        contactPhone: phone.sanitized,
        contactCountry,
        contactName: person.sanitized,
        contactEmail: email.sanitized,
        desiredLogin: login.sanitized,
        password: pass.sanitized,
        telegramSessionCode: tgSession?.sessionCode || '',
        notes: notesRes.sanitized,
      },
    };
  }, [
    companyName,
    stirCode,
    contactPhone,
    contactCountry,
    contactName,
    contactEmail,
    desiredLogin,
    password,
    confirmPassword,
    notes,
    loginCheckState,
    tgSession,
  ]);

  function markTouched(field: FieldKey) {
    setTouched((prev) => ({ ...prev, [field]: true }));
  }

  function clearFieldTransient(field: FieldKey) {
    setInstantErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    setServerErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    setFormError('');
  }

  function getFieldError(field: FieldKey): string | undefined {
    return instantErrors[field] || serverErrors[field] || validation.fieldErrors[field];
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;

    setTouched({
      companyName: true,
      stirCode: true,
      contactPhone: true,
      contactName: true,
      contactEmail: true,
      desiredLogin: true,
      password: true,
      confirmPassword: true,
      notes: true,
    });
    setFormError('');
    setSuccessMsg('');

    if (!validation.isValid) {
      const order: Array<{ key: FieldKey; el: HTMLInputElement | HTMLTextAreaElement | null }> = [
        { key: 'companyName', el: companyNameRef.current },
        { key: 'stirCode', el: stirRef.current },
        { key: 'contactPhone', el: phoneRef.current },
        { key: 'contactName', el: contactNameRef.current },
        { key: 'contactEmail', el: contactEmailRef.current },
        { key: 'desiredLogin', el: desiredLoginRef.current },
        { key: 'password', el: passwordRef.current },
        { key: 'confirmPassword', el: confirmPasswordRef.current },
        { key: 'notes', el: notesRef.current },
      ];
      const firstBad = order.find((item) => Boolean(getFieldError(item.key)));
      if (firstBad?.el) {
        firstBad.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => firstBad.el?.focus(), 60);
      }
      return;
    }

    if (tgSession?.enabled && !tgVerified) {
      setTgError(
        `Avval @${tgSession.botUsername} Telegram botiga kirib Start tugmasini bosing (xabarnoma shu bot orqali yuboriladi).`
      );
      telegramBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const res = await fetch('/api/public/register-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validation.sanitized),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        message?: string;
        fieldErrors?: Partial<Record<FieldKey | 'telegram', string>>;
      };

      if (!res.ok) {
        if (json.fieldErrors) {
          const { telegram, ...rest } = json.fieldErrors;
          setServerErrors(rest);
          if (telegram) {
            setTgError(telegram);
            telegramBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
        setFormError(json.error || 'So‘rov yuborishda xatolik yuz berdi.');
        return;
      }

      // Reset all inputs & validation states ONLY after backend confirmation
      setCompanyName('');
      setStirCode('');
      setContactPhone('');
      setContactCountry('UZ');
      setContactName('');
      setContactEmail('');
      setDesiredLogin('');
      setPassword('');
      setConfirmPassword('');
      setNotes('');
      setLoginCheckState({ checkedLogin: '', checking: false, available: null });
      setTouched({
        companyName: false,
        stirCode: false,
        contactPhone: false,
        contactName: false,
        contactEmail: false,
        desiredLogin: false,
        password: false,
        confirmPassword: false,
        notes: false,
      });
      setInstantErrors({});
      setServerErrors({});
      setFormError('');
      setTgError('');
      setSuccessMsg(json.message || REGISTRATION_SUCCESS_MESSAGE);
      await initTelegramSession();
    } catch {
      setFormError('Server bilan aloqa o‘rnatib bo‘lmadi. Qayta urinib ko‘ring.');
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  }

  const loginErr = getFieldError('desiredLogin');
  const loginIsGreen =
    touched.desiredLogin &&
    !loginErr &&
    !loginCheckState.checking &&
    loginCheckState.available === true;

  const passErr = getFieldError('password');
  const confirmErr = getFieldError('confirmPassword');

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-xl">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0F3D6E] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Bosh sahifaga qaytish
        </Link>

        <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0F3D6E]">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Korxonani ro‘yxatdan o‘tkazish so‘rovi</h1>
              <p className="text-xs text-slate-500">
                Tekshiruvdan so‘ng Platforma administratori korxonangizga ruxsat beradi va yaratgan loginingiz faollashadi.
              </p>
            </div>
          </div>

          {successMsg && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>{successMsg}</div>
            </div>
          )}

          {formError && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm font-medium text-rose-800">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div>{formError}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            <ValidatedInput
              id="reg-company-name"
              inputRef={companyNameRef}
              label="Korxona yuridik nomi *"
              required
              maxLength={200}
              value={companyName}
              onChange={(val) => {
                setCompanyName(val);
                clearFieldTransient('companyName');
              }}
              onBlur={() => {
                markTouched('companyName');
                setCompanyName((v) => v.replace(/\s+/g, ' ').trim());
              }}
              placeholder='Masalan, "Farg‘ona Milk" MChJ'
              touched={touched.companyName}
              error={getFieldError('companyName')}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <StirInput
                id="reg-stir"
                inputRef={stirRef}
                label="STIR (INN) *"
                required
                value={stirCode}
                onChange={(val) => {
                  setStirCode(val);
                  clearFieldTransient('stirCode');
                }}
                onRejectInput={(msg) => {
                  markTouched('stirCode');
                  setInstantErrors((prev) => ({ ...prev, stirCode: msg }));
                }}
                onBlur={() => markTouched('stirCode')}
                touched={touched.stirCode}
                error={getFieldError('stirCode')}
              />

              <InternationalPhoneInput
                id="reg-phone"
                inputRef={phoneRef}
                label="Telefon raqam"
                required={false}
                value={contactPhone}
                country={contactCountry}
                onCountryChange={(c) => {
                  setContactCountry(c);
                  clearFieldTransient('contactPhone');
                }}
                onChange={(e164, c) => {
                  setContactPhone(e164);
                  setContactCountry(c);
                  clearFieldTransient('contactPhone');
                }}
                onRejectInput={(msg) => {
                  markTouched('contactPhone');
                  setInstantErrors((prev) => ({ ...prev, contactPhone: msg }));
                }}
                onBlur={() => markTouched('contactPhone')}
                touched={touched.contactPhone}
                error={getFieldError('contactPhone')}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <ValidatedInput
                id="reg-contact-name"
                inputRef={contactNameRef}
                label="Mas’ul shaxs (F.I.Sh.) *"
                required
                maxLength={150}
                value={contactName}
                onChange={(val) => {
                  setContactName(val);
                  clearFieldTransient('contactName');
                }}
                onBlur={() => {
                  markTouched('contactName');
                  setContactName((v) => v.normalize('NFC').replace(/\s+/g, ' ').trim());
                }}
                placeholder="Masalan, Homidjonov Hasanboy Azizjon o‘g‘li"
                touched={touched.contactName}
                error={getFieldError('contactName')}
              />

              <ValidatedInput
                id="reg-contact-email"
                inputRef={contactEmailRef}
                label="Email *"
                type="email"
                required
                maxLength={254}
                value={contactEmail}
                onChange={(val) => {
                  setContactEmail(val);
                  clearFieldTransient('contactEmail');
                }}
                onBlur={() => {
                  markTouched('contactEmail');
                  setContactEmail((v) => v.trim());
                }}
                placeholder="example@company.com"
                autoComplete="email"
                touched={touched.contactEmail}
                error={getFieldError('contactEmail')}
              />
            </div>

            {/* Login va Parol yaratish bo'limi */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#0F3D6E]">
                <Lock className="h-3.5 w-3.5" />
                Tizimga kirish uchun Login va Parol yarating
              </div>

              <div>
                <label htmlFor="reg-login" className="mb-1 block text-xs font-semibold text-slate-700">
                  Korxona administratori logini *
                </label>
                <div className="relative">
                  <input
                    ref={desiredLoginRef}
                    id="reg-login"
                    type="text"
                    required
                    maxLength={32}
                    autoComplete="username"
                    value={desiredLogin}
                    onChange={(e) => {
                      setDesiredLogin(e.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, ''));
                      clearFieldTransient('desiredLogin');
                    }}
                    onBlur={() => markTouched('desiredLogin')}
                    placeholder="Masalan, fargona_milk"
                    className={`w-full rounded-xl border bg-white px-3.5 py-2.5 pr-9 font-mono text-sm text-slate-900 transition-all duration-150 focus:outline-none ${
                      touched.desiredLogin && loginErr
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-200'
                        : loginIsGreen
                          ? 'border-emerald-500 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200'
                          : 'border-slate-300 focus:border-[#0F3D6E] focus:ring-2 focus:ring-blue-100'
                    }`}
                  />
                  {loginCheckState.checking && (
                    <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-slate-400" />
                  )}
                  {loginIsGreen && (
                    <CheckCircle2 className="absolute right-3 top-3 h-4 w-4 text-emerald-600" />
                  )}
                  {touched.desiredLogin && loginErr && !loginCheckState.checking && (
                    <AlertCircle className="absolute right-3 top-3 h-4 w-4 text-rose-600" />
                  )}
                </div>
                {touched.desiredLogin && loginErr ? (
                  <p className="mt-1 text-xs font-medium text-rose-600">{loginErr}</p>
                ) : loginCheckState.checking ? (
                  <p className="mt-1 text-xs text-slate-500">Login band emasligi tekshirilmoqda...</p>
                ) : loginCheckState.available === true && desiredLogin ? (
                  <p className="mt-1 text-xs font-medium text-emerald-700">
                    ✓ Ushbu login bo‘sh — ruxsat berilgach shu login bilan kirasiz.
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Kamida 4 ta lotin harfi/raqam. Avval band qilingan login qabul qilinmaydi.
                  </p>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="reg-password" className="mb-1 block text-xs font-semibold text-slate-700">
                    Kirish paroli *
                  </label>
                  <div className="relative">
                    <input
                      ref={passwordRef}
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      maxLength={72}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        clearFieldTransient('password');
                      }}
                      onBlur={() => markTouched('password')}
                      placeholder="Kamida 8 ta belgi"
                      className={`w-full rounded-xl border bg-white px-3.5 py-2.5 pr-9 text-sm text-slate-900 transition-all duration-150 focus:outline-none ${
                        touched.password && passErr
                          ? 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-200'
                          : touched.password && !passErr && password
                            ? 'border-emerald-500 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200'
                            : 'border-slate-300 focus:border-[#0F3D6E] focus:ring-2 focus:ring-blue-100'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label="Parolni ko‘rsatish"
                      className="absolute right-2.5 top-2.5 rounded p-0.5 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {touched.password && passErr && (
                    <p className="mt-1 text-xs font-medium text-rose-600">{passErr}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="reg-password-confirm" className="mb-1 block text-xs font-semibold text-slate-700">
                    Parolni tasdiqlang *
                  </label>
                  <input
                    ref={confirmPasswordRef}
                    id="reg-password-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    maxLength={72}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      clearFieldTransient('confirmPassword');
                    }}
                    onBlur={() => markTouched('confirmPassword')}
                    placeholder="Parolni qayta kiriting"
                    className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-all duration-150 focus:outline-none ${
                      touched.confirmPassword && confirmErr
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-200'
                        : touched.confirmPassword && !confirmErr && confirmPassword
                          ? 'border-emerald-500 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200'
                          : 'border-slate-300 focus:border-[#0F3D6E] focus:ring-2 focus:ring-blue-100'
                    }`}
                  />
                  {touched.confirmPassword && confirmErr && (
                    <p className="mt-1 text-xs font-medium text-rose-600">{confirmErr}</p>
                  )}
                </div>
              </div>
            </div>

            <ValidatedTextarea
              id="reg-notes"
              textareaRef={notesRef}
              label="Ishlab chiqariladigan mahsulotlar va izoh"
              rows={2}
              maxLength={1000}
              value={notes}
              onChange={(val) => {
                setNotes(val);
                clearFieldTransient('notes');
              }}
              onBlur={() => markTouched('notes')}
              placeholder="Masalan, sut, qatiq, pishloq va boshqa sut mahsulotlarini ishlab chiqaramiz."
              touched={touched.notes}
              error={getFieldError('notes')}
            />

            {/* Telegram bot /start ulanishi */}
            {tgSession?.enabled && (
              <div
                ref={telegramBoxRef}
                id="reg-telegram-box"
                className={`rounded-xl border p-4 transition-all duration-200 ${
                  tgVerified
                    ? 'border-emerald-300 bg-emerald-50'
                    : tgError
                      ? 'border-rose-300 bg-rose-50'
                      : 'border-sky-200 bg-sky-50'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <Send className="h-4 w-4 text-sky-600" />
                      Telegram botga ulanish *
                    </div>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Saytga kirish ruxsati berilganda va muhim xabarlar sizga{' '}
                      <span className="font-mono font-bold text-[#0F3D6E]">@{tgSession.botUsername}</span>{' '}
                      Telegram boti orqali yuboriladi. Avval botga kirib <strong>Start</strong> tugmasini bosing:
                    </p>
                  </div>
                  {tgVerified && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Bot ulandi ({tgLang.toUpperCase()})
                    </span>
                  )}
                </div>

                {tgVerified ? (
                  <div className="mt-2.5 text-xs font-semibold text-emerald-800">
                    ✅ Telegram bot tasdiqlandi{tgUsername ? ` (@${tgUsername})` : ''}. Endi ro‘yxatdan o‘tish so‘rovini yuborishingiz mumkin!
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <a
                      href={tgSession.startUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-all duration-200 hover:bg-sky-700"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Telegram botga o‘tish va /start bosish
                    </a>
                    <button
                      type="button"
                      onClick={() => void checkTelegramStatus(true)}
                      disabled={tgChecking}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      {tgChecking ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      Start bosdim — Tekshirish
                    </button>
                  </div>
                )}

                {tgError && !tgVerified && (
                  <p className="mt-2 text-xs font-medium text-rose-700">{tgError}</p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || loginCheckState.checking}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F3D6E] px-4 py-3 text-sm font-bold text-white transition-all duration-200 hover:bg-[#1e5b94] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? 'Yuborilmoqda...' : 'So‘rov yuborish'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
