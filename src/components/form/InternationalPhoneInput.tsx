'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js';
import { AlertCircle, CheckCircle2, ChevronDown, Globe, Search } from 'lucide-react';
import { detectPhoneCountry } from '@/lib/validation/enterprise';

interface CountryOption {
  code: CountryCode;
  badge: string;
  name: string;
  dial: string;
}

const STATIC_COUNTRY_NAMES: Partial<Record<CountryCode, { name: string; badge?: string }>> = {
  UZ: { name: 'O‘zbekiston', badge: 'UZ' },
  KZ: { name: 'Qozog‘iston', badge: 'KZ' },
  RU: { name: 'Rossiya', badge: 'RU' },
  TR: { name: 'Turkiya', badge: 'TR' },
  KG: { name: 'Qirg‘iziston', badge: 'KG' },
  TJ: { name: 'Tojikiston', badge: 'TJ' },
  TM: { name: 'Turkmaniston', badge: 'TM' },
  US: { name: 'AQSH', badge: 'US' },
  GB: { name: 'Buyuk Britaniya (UK)', badge: 'UK' },
  DE: { name: 'Germaniya', badge: 'DE' },
  CN: { name: 'Xitoy', badge: 'CN' },
  KR: { name: 'Janubiy Koreya', badge: 'KR' },
  AE: { name: 'BAA', badge: 'AE' },
  SA: { name: 'Saudiya Arabistoni', badge: 'SA' },
  FR: { name: 'Fransiya', badge: 'FR' },
  IT: { name: 'Italiya', badge: 'IT' },
  JP: { name: 'Yaponiya', badge: 'JP' },
  IN: { name: 'Hindiston', badge: 'IN' },
  PL: { name: 'Polsha', badge: 'PL' },
  AZ: { name: 'Ozarbayjon', badge: 'AZ' },
  BY: { name: 'Belarus', badge: 'BY' },
  UA: { name: 'Ukraina', badge: 'UA' },
};

const PRIORITY_ORDER: CountryCode[] = ['UZ', 'KZ', 'RU', 'TR', 'KG', 'TJ', 'US', 'GB', 'DE', 'CN', 'KR'];

const COUNTRIES_CACHE: CountryOption[] = (() => {
  const orderMap = new Map(PRIORITY_ORDER.map((c, i) => [c, i]));
  return getCountries()
    .map((code) => {
      const meta = STATIC_COUNTRY_NAMES[code];
      return {
        code,
        badge: meta?.badge || code,
        name: meta?.name || code,
        dial: `+${getCountryCallingCode(code)}`,
        order: orderMap.get(code) ?? 999,
      };
    })
    .sort((a, b) => (a.order !== b.order ? a.order - b.order : a.name.localeCompare(b.name)))
    .map(({ code, badge, name, dial }) => ({ code, badge, name, dial }));
})();

function formatFullInternationalDisplay(rawE164: string): string {
  if (!rawE164) return '';
  const clean = rawE164.replace(/[^\d+]/g, '');
  if (!clean) return '';
  if (clean.startsWith('+998')) {
    const rest = clean.slice(4, 13);
    if (rest.length === 0) return '+998';
    if (rest.length <= 2) return `+998 ${rest}`;
    if (rest.length <= 5) return `+998 ${rest.slice(0, 2)} ${rest.slice(2)}`;
    if (rest.length <= 7) return `+998 ${rest.slice(0, 2)} ${rest.slice(2, 5)}-${rest.slice(5)}`;
    return `+998 ${rest.slice(0, 2)} ${rest.slice(2, 5)}-${rest.slice(5, 7)}-${rest.slice(7, 9)}`;
  }
  const formatter = new AsYouType();
  return formatter.input(clean);
}

interface InternationalPhoneInputProps {
  id?: string;
  label?: string;
  required?: boolean;
  value: string;
  country?: CountryCode;
  onCountryChange?: (nextCountry: CountryCode) => void;
  onChange: (nextE164: string, currentCountry: CountryCode) => void;
  onRejectInput?: (errorMessage: string) => void;
  onBlur?: () => void;
  error?: string;
  touched?: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  className?: string;
}

export function InternationalPhoneInput({
  id = 'phone-input',
  label = 'Telefon raqam',
  required = false,
  value,
  country: controlledCountry,
  onCountryChange,
  onChange,
  onRejectInput,
  onBlur,
  error,
  touched,
  inputRef: externalRef,
  className = '',
}: InternationalPhoneInputProps) {
  const [internalCountry, setInternalCountry] = useState<CountryCode>('UZ');
  const activeCountry = controlledCountry || internalCountry;

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const internalInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = externalRef || internalInputRef;

  const detectedFromValue = detectPhoneCountry(value);
  const displayBadge = detectedFromValue.badge || (value ? '' : 'UZ');
  const displayValue = formatFullInternationalDisplay(value);

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return COUNTRIES_CACHE;
    return COUNTRIES_CACHE.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.dial.includes(q) ||
        c.badge.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q)
    );
  }, [countrySearch]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  function normalizeAndEmit(rawInput: string) {
    if (/[a-zA-Z\p{L}]/u.test(rawInput)) {
      onRejectInput?.('Telefon raqamiga faqat raqam kiriting.');
    }

    const stripped = rawInput.replace(/[^\d+]/g, '');
    if (!stripped) {
      onChange('', activeCountry);
      return;
    }

    // Ensure leading '+' when user types digits directly (e.g., 998901234567 or +7912...)
    let nextE164 = stripped.startsWith('+') ? stripped : `+${stripped}`;
    // Prevent duplicate '+'
    nextE164 = `+${nextE164.slice(1).replace(/\+/g, '').slice(0, 15)}`;

    const detected = detectPhoneCountry(nextE164);
    const nextCountry = detected.code || activeCountry;
    if (detected.code && detected.code !== activeCountry) {
      setInternalCountry(detected.code);
      onCountryChange?.(detected.code);
    }

    if (nextCountry === 'UZ' && nextE164.startsWith('+998')) {
      nextE164 = `+998${nextE164.slice(4, 13)}`;
    }

    onChange(nextE164, nextCountry);
  }

  function handleSelectCountry(nextCountry: CountryCode) {
    setInternalCountry(nextCountry);
    onCountryChange?.(nextCountry);
    setDropdownOpen(false);
    setCountrySearch('');
    const dial = `+${getCountryCallingCode(nextCountry)}`;
    onChange(dial, nextCountry);
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const navKeys = ['Backspace', 'Delete', 'Tab', 'Escape', 'Enter', 'ArrowLeft', 'ArrowRight', 'Home', 'End', '+'];
    if (navKeys.includes(e.key)) return;
    if (!/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      onRejectInput?.('Telefon raqamiga faqat raqam kiriting.');
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text').trim();
    if (!pasted) return;
    e.preventDefault();
    if (/[a-zA-Z\p{L}]/u.test(pasted)) {
      onRejectInput?.('Telefon raqamiga faqat raqam kiriting.');
      return;
    }
    normalizeAndEmit(pasted);
  }

  const parsedCurrent = value ? parsePhoneNumberFromString(value, activeCountry) : undefined;
  const isUzValid =
    activeCountry === 'UZ' &&
    value.startsWith('+998') &&
    /^\+998[1-9][0-9]{8}$/.test(value.replace(/[^\d+]/g, ''));
  const isValidFilled = Boolean(value && value.length > 4 && (isUzValid || parsedCurrent?.isValid()));

  const showError = Boolean(error && (touched || value.length > 0));
  const showSuccess = !showError && isValidFilled;

  const wrapperBorder = showError
    ? 'border-rose-500 focus-within:border-rose-500 focus-within:ring-rose-500/15'
    : showSuccess
      ? 'border-emerald-500 focus-within:border-emerald-500 focus-within:ring-emerald-500/15'
      : 'border-slate-300 focus-within:border-[#185FA5] focus-within:ring-blue-500/15';

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      {label && (
        <label htmlFor={id} className="mb-1 block text-sm font-semibold text-slate-700">
          {label}
        </label>
      )}

      <div
        className={`flex items-center rounded-xl border bg-white transition-all duration-200 focus-within:ring-4 ${wrapperBorder}`}
      >
        <button
          type="button"
          onClick={() => setDropdownOpen((v) => !v)}
          aria-label="Davlat kodini tanlash"
          title="Davlat kodini tanlash"
          className="flex shrink-0 items-center gap-1 rounded-l-xl border-r border-slate-200 bg-slate-50 px-2.5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
        >
          {displayBadge ? (
            <span className="rounded bg-[#0F3D6E]/10 px-1.5 py-0.5 text-[11px] font-extrabold text-[#0F3D6E]">
              {displayBadge}
            </span>
          ) : (
            <Globe className="h-4 w-4 text-slate-500" />
          )}
          <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
        </button>

        <input
          ref={inputRef}
          id={id}
          type="tel"
          inputMode="tel"
          required={required}
          value={displayValue}
          onChange={(e) => normalizeAndEmit(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onBlur={onBlur}
          placeholder="+998 90 123 45 67"
          autoComplete="tel"
          className="min-w-0 flex-1 rounded-r-xl bg-transparent py-2.5 pl-3 pr-9 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />

        <div className="pointer-events-none pr-3">
          {showSuccess && <CheckCircle2 className="h-4 w-4 text-emerald-600 sb-pop" />}
          {showError && <AlertCircle className="h-4 w-4 text-rose-500 sb-pop" />}
        </div>
      </div>

      {dropdownOpen && (
        <div className="sb-slide-down absolute left-0 z-50 mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={countrySearch}
              onChange={(e) => setCountrySearch(e.target.value)}
              placeholder="Davlat yoki kod (+998, RU, UK, TR)..."
              autoFocus
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs focus:border-[#185FA5] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-50">
            {filteredCountries.length === 0 ? (
              <div className="px-3 py-2 text-xs text-slate-500">Davlat topilmadi</div>
            ) : (
              filteredCountries.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => handleSelectCountry(c.code)}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition ${
                    c.code === activeCountry
                      ? 'bg-blue-50 font-bold text-[#0F3D6E]'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                      {c.badge}
                    </span>
                    <span className="truncate">{c.name}</span>
                  </span>
                  <span className="ml-2 shrink-0 font-mono text-slate-500">{c.dial}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {showError && <p className="mt-1 text-xs font-medium text-rose-600 sb-slide-down">{error}</p>}
    </div>
  );
}
