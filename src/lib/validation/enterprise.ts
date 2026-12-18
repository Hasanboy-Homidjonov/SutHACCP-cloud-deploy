import { z } from 'zod';
import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js';

export interface FieldValidationResult {
  valid: boolean;
  sanitized: string;
  error?: string;
}

export const REGISTRATION_SUCCESS_MESSAGE =
  'So‘rovingiz muvaffaqiyatli qabul qilindi. Platforma administratori ma’lumotlaringizni tekshirgandan so‘ng korxona akkauntini faollashtiradi.';

/**
 * Collapses repeated whitespace and rejects/strips executable HTML/JS snippets.
 */
export function hasUnsafeHtmlOrScript(raw: string): boolean {
  const s = raw || '';
  return (
    /<\s*\/?\s*[a-zA-Z][^>]*>/.test(s) ||
    /javascript\s*:/i.test(s) ||
    /on(load|error|click|mouseover|focus|input)\s*=/i.test(s)
  );
}

export function normalizeSingleLine(raw: string): string {
  return (raw || '').normalize('NFC').replace(/\s+/g, ' ').trim();
}

export function sanitizePlainText(raw: string): string {
  return (raw || '')
    .normalize('NFC')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/javascript\s*:/gi, '')
    .trim();
}

/**
 * 1. Korxona yuridik nomi validation (2..200 chars, international scripts, numbers, company punctuation, no HTML/JS)
 */
export function validateCompanyName(raw: string): FieldValidationResult {
  const sanitized = normalizeSingleLine(raw);
  if (!sanitized) {
    return { valid: false, sanitized, error: 'Korxonaning yuridik nomini to‘g‘ri kiriting.' };
  }
  const len = Array.from(sanitized).length;
  if (len < 2 || len > 200) {
    return { valid: false, sanitized, error: 'Korxonaning yuridik nomini to‘g‘ri kiriting.' };
  }
  if (hasUnsafeHtmlOrScript(raw) || /[\p{C}]/u.test(sanitized)) {
    return { valid: false, sanitized, error: 'Korxonaning yuridik nomini to‘g‘ri kiriting.' };
  }
  // Must include at least one Unicode letter or digit and contain no stray angle brackets
  if (!/[\p{L}\p{N}]/u.test(sanitized) || /[<>]/.test(sanitized)) {
    return { valid: false, sanitized, error: 'Korxonaning yuridik nomini to‘g‘ri kiriting.' };
  }
  if (!/^[\p{L}\p{N}\s.,'"‘’ʼʻ`“”«»()\-&/№+]+$/u.test(sanitized)) {
    return { valid: false, sanitized, error: 'Korxonaning yuridik nomini to‘g‘ri kiriting.' };
  }
  return { valid: true, sanitized };
}

/**
 * 2. STIR (INN) validation — strict 9 ASCII digits stored as string
 */
export function validateStirCode(raw: string): FieldValidationResult {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { valid: false, sanitized: '', error: 'STIR raqamini kiriting.' };
  }
  if (!/^[0-9]+$/.test(trimmed)) {
    return { valid: false, sanitized: trimmed, error: 'STIR faqat raqamlardan iborat bo‘lishi kerak.' };
  }
  if (!/^[0-9]{9}$/.test(trimmed)) {
    return { valid: false, sanitized: trimmed, error: 'STIR aniq 9 xonali bo‘lishi kerak.' };
  }
  return { valid: true, sanitized: trimmed };
}

/**
 * Detects ISO country code & short badge (UZ, RU, UK, US, TR...) from an international phone string.
 */
export function detectPhoneCountry(rawPhone: string): {
  code: CountryCode | '';
  badge: string;
  dial: string;
} {
  const cleaned = (rawPhone || '').replace(/[^\d+]/g, '');
  if (!cleaned) return { code: '', badge: '', dial: '' };

  const withPlus = cleaned.startsWith('+')
    ? cleaned
    : cleaned.startsWith('998')
      ? `+${cleaned}`
      : '';

  if (!withPlus) return { code: '', badge: '', dial: '' };

  const parsed = parsePhoneNumberFromString(withPlus);
  if (parsed?.country) {
    const code = parsed.country;
    return {
      code,
      badge: code === 'GB' ? 'UK' : code,
      dial: `+${getCountryCallingCode(code)}`,
    };
  }

  const d = withPlus.slice(1);
  if (d.startsWith('998')) return { code: 'UZ', badge: 'UZ', dial: '+998' };
  if (d.startsWith('996')) return { code: 'KG', badge: 'KG', dial: '+996' };
  if (d.startsWith('992')) return { code: 'TJ', badge: 'TJ', dial: '+992' };
  if (d.startsWith('993')) return { code: 'TM', badge: 'TM', dial: '+993' };
  if (d.startsWith('994')) return { code: 'AZ', badge: 'AZ', dial: '+994' };
  if (d.startsWith('375')) return { code: 'BY', badge: 'BY', dial: '+375' };
  if (d.startsWith('380')) return { code: 'UA', badge: 'UA', dial: '+380' };
  if (d.startsWith('90')) return { code: 'TR', badge: 'TR', dial: '+90' };
  if (d.startsWith('44')) return { code: 'GB', badge: 'UK', dial: '+44' };
  if (d.startsWith('49')) return { code: 'DE', badge: 'DE', dial: '+49' };
  if (d.startsWith('86')) return { code: 'CN', badge: 'CN', dial: '+86' };
  if (d.startsWith('82')) return { code: 'KR', badge: 'KR', dial: '+82' };
  if (d.startsWith('7')) {
    if (d[1] === '7' || d[1] === '6') return { code: 'KZ', badge: 'KZ', dial: '+7' };
    return { code: 'RU', badge: 'RU', dial: '+7' };
  }
  if (d.startsWith('1')) return { code: 'US', badge: 'US', dial: '+1' };
  return { code: '', badge: '', dial: '' };
}

/**
 * 3. International Phone validation via libphonenumber-js
 */
export function validateInternationalPhone(
  rawPhone: string,
  countryCode: CountryCode = 'UZ',
  required = false
): FieldValidationResult {
  const raw = (rawPhone || '').trim();
  if (!raw) {
    if (!required) return { valid: true, sanitized: '' };
    return { valid: false, sanitized: '', error: 'Telefon raqamini to‘liq kiriting.' };
  }

  // Reject any alphabetic letters accidentally sent in API or pasted text
  if (/[a-zA-Z\p{L}]/u.test(raw)) {
    return { valid: false, sanitized: raw, error: 'Telefon raqamiga faqat raqam kiriting.' };
  }

  const cleanDigits = raw.replace(/[^\d+]/g, '');
  if (!cleanDigits || cleanDigits === '+') {
    if (!required) return { valid: true, sanitized: '' };
    return { valid: false, sanitized: '', error: 'Telefon raqamini to‘liq kiriting.' };
  }

  const detected = detectPhoneCountry(cleanDigits);
  const resolvedCountry: CountryCode = detected.code || countryCode;
  const callingCode = getCountryCallingCode(resolvedCountry);

  let e164Candidate = cleanDigits;
  if (!e164Candidate.startsWith('+')) {
    if (cleanDigits.startsWith('998') && cleanDigits.length >= 12) {
      e164Candidate = `+${cleanDigits}`;
    } else {
      e164Candidate = `+${callingCode}${cleanDigits.replace(/^\+/, '')}`;
    }
  }

  // Explicit check when country is UZ: exact 9 national digits after +998 (covers all active UZ codes incl. 77, 50, 20, 33, 55, 71, 88, 90..99)
  if (resolvedCountry === 'UZ' && e164Candidate.startsWith('+998')) {
    const national = e164Candidate.slice(4);
    if (national.length === 0) {
      if (!required) return { valid: true, sanitized: '' };
      return { valid: false, sanitized: '', error: 'Telefon raqamini to‘liq kiriting.' };
    }
    if (national.length < 9) {
      return { valid: false, sanitized: e164Candidate, error: 'Telefon raqamini to‘liq kiriting.' };
    }
    if (national.length > 9 || /^0/.test(national)) {
      return {
        valid: false,
        sanitized: e164Candidate,
        error: 'Telefon raqami tanlangan davlat formatiga mos emas.',
      };
    }
    return { valid: true, sanitized: `+998${national}` };
  }

  const parsed = parsePhoneNumberFromString(e164Candidate, resolvedCountry);
  if (!parsed) {
    return { valid: false, sanitized: e164Candidate, error: 'Telefon raqamini to‘liq kiriting.' };
  }

  if (!parsed.isPossible()) {
    return { valid: false, sanitized: e164Candidate, error: 'Telefon raqamini to‘liq kiriting.' };
  }
  if (!parsed.isValid()) {
    return {
      valid: false,
      sanitized: e164Candidate,
      error: 'Telefon raqami tanlangan davlat formatiga mos emas.',
    };
  }

  return { valid: true, sanitized: parsed.number };
}

/**
 * 4. Mas’ul shaxs (F.I.Sh.) international Unicode validation
 * Supports 1+ words, preserves user casing, Unicode NFC normalized, no numbers/emojis/@#$%^*=.
 */
export function validatePersonName(raw: string): FieldValidationResult {
  const sanitized = normalizeSingleLine(raw);
  if (!sanitized) {
    return { valid: false, sanitized, error: 'Mas’ul shaxsning ism-familiyasini kiriting.' };
  }
  const cpLength = Array.from(sanitized).length;
  if (cpLength > 150) {
    return { valid: false, sanitized, error: 'Ism 150 ta belgidan oshmasligi kerak.' };
  }
  // Reject digits, emojis, and forbidden punctuation while allowing all Unicode letters + combining marks + apostrophes + hyphen + dot + space
  if (
    /[\p{N}\p{Extended_Pictographic}]/u.test(sanitized) ||
    !/\p{L}/u.test(sanitized) ||
    !/^[\p{L}\p{M}\s.'‘’ʼʻ`\-]+$/u.test(sanitized)
  ) {
    return {
      valid: false,
      sanitized,
      error: 'Ismda raqam va ruxsat etilmagan belgilar mavjud.',
    };
  }
  return { valid: true, sanitized };
}

/**
 * 5. Email validation (max 254, no internal whitespace, valid domain)
 */
const emailZodSchema = z.string().max(254).email();

export function validateEmail(raw: string, required = true): FieldValidationResult {
  const sanitized = (raw || '').trim().toLowerCase();
  if (!sanitized) {
    if (!required) return { valid: true, sanitized: '' };
    return { valid: false, sanitized: '', error: 'To‘g‘ri elektron pochta manzilini kiriting.' };
  }
  if (sanitized.length > 254 || /\s/.test(sanitized)) {
    return { valid: false, sanitized, error: 'To‘g‘ri elektron pochta manzilini kiriting.' };
  }
  const parsed = emailZodSchema.safeParse(sanitized);
  if (!parsed.success) {
    return { valid: false, sanitized, error: 'To‘g‘ri elektron pochta manzilini kiriting.' };
  }
  const [, domain = ''] = sanitized.split('@');
  if (!domain.includes('.') || domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) {
    return { valid: false, sanitized, error: 'To‘g‘ri elektron pochta manzilini kiriting.' };
  }
  return { valid: true, sanitized };
}

/**
 * 6. Notes / Products description validation (optional, max 1000 chars, HTML/JS safe)
 */
export function validateNotes(raw: string): FieldValidationResult {
  const input = (raw || '').normalize('NFC');
  const len = Array.from(input).length;
  if (len > 1000) {
    return {
      valid: false,
      sanitized: sanitizePlainText(input),
      error: 'Izoh matni 1000 ta belgidan oshmasligi kerak.',
    };
  }
  if (hasUnsafeHtmlOrScript(input)) {
    return {
      valid: false,
      sanitized: sanitizePlainText(input),
      error: 'Izohda HTML yoki skript kodlari ishlatilishi mumkin emas.',
    };
  }
  return { valid: true, sanitized: sanitizePlainText(input) };
}

/**
 * 7. Desired Login validation (4-32 chars, lowercase Latin letters, digits, _ . -)
 */
export function validateDesiredLogin(raw: string): FieldValidationResult {
  const sanitized = (raw || '').trim().toLowerCase();
  if (!sanitized) {
    return { valid: false, sanitized: '', error: 'Korxona administratori uchun login kiriting.' };
  }
  if (sanitized.length < 4 || sanitized.length > 32) {
    return {
      valid: false,
      sanitized,
      error: 'Login kamida 4 va ko‘pi bilan 32 ta belgidan iborat bo‘lishi kerak.',
    };
  }
  if (!/^[a-z0-9][a-z0-9_.-]{3,31}$/.test(sanitized)) {
    return {
      valid: false,
      sanitized,
      error: 'Login harf yoki raqam bilan boshlanib, faqat lotin harflari, raqam va _ . - belgilaridan iborat bo‘lishi kerak.',
    };
  }
  return { valid: true, sanitized };
}

/**
 * 8. Registration Password validation (8-72 chars, min 1 letter + 1 digit)
 */
export function validateRegistrationPassword(raw: string): FieldValidationResult {
  const val = raw || '';
  if (!val) {
    return { valid: false, sanitized: '', error: 'Kirish parolini kiriting.' };
  }
  if (val.length < 8) {
    return { valid: false, sanitized: '', error: 'Parol kamida 8 ta belgidan iborat bo‘lishi kerak.' };
  }
  if (val.length > 72) {
    return { valid: false, sanitized: '', error: 'Parol 72 ta belgidan oshmasligi kerak.' };
  }
  if (!/[A-Za-z]/.test(val) || !/[0-9]/.test(val)) {
    return {
      valid: false,
      sanitized: '',
      error: 'Parolda kamida 1 ta lotin harfi va 1 ta raqam bo‘lishi shart.',
    };
  }
  return { valid: true, sanitized: val };
}

/**
 * Full Registration Payload Zod Schema (shared between Frontend and Backend)
 */
export function validateRegistrationPayload(input: {
  companyName?: string;
  stirCode?: string;
  contactName?: string;
  contactPhone?: string;
  contactCountry?: string;
  contactEmail?: string;
  desiredLogin?: string;
  password?: string;
  notes?: string;
}): {
  ok: boolean;
  fieldErrors: Record<string, string>;
  data: {
    companyName: string;
    stirCode: string;
    contactName: string;
    contactPhone: string;
    contactEmail: string;
    desiredLogin: string;
    password: string;
    notes: string;
  };
} {
  const fieldErrors: Record<string, string> = {};

  const cName = validateCompanyName(input.companyName || '');
  if (!cName.valid && cName.error) fieldErrors.companyName = cName.error;

  const stir = validateStirCode(input.stirCode || '');
  if (!stir.valid && stir.error) fieldErrors.stirCode = stir.error;

  const person = validatePersonName(input.contactName || '');
  if (!person.valid && person.error) fieldErrors.contactName = person.error;

  const rawCountry = (input.contactCountry || 'UZ').toUpperCase() as CountryCode;
  const supported = getCountries().includes(rawCountry) ? rawCountry : 'UZ';
  const phone = validateInternationalPhone(input.contactPhone || '', supported, false);
  if (!phone.valid && phone.error) fieldErrors.contactPhone = phone.error;

  const email = validateEmail(input.contactEmail || '', true);
  if (!email.valid && email.error) fieldErrors.contactEmail = email.error;

  const login = validateDesiredLogin(input.desiredLogin || '');
  if (!login.valid && login.error) fieldErrors.desiredLogin = login.error;

  const password = validateRegistrationPassword(input.password || '');
  if (!password.valid && password.error) fieldErrors.password = password.error;

  const notes = validateNotes(input.notes || '');
  if (!notes.valid && notes.error) fieldErrors.notes = notes.error;

  return {
    ok: Object.keys(fieldErrors).length === 0,
    fieldErrors,
    data: {
      companyName: cName.sanitized,
      stirCode: stir.sanitized,
      contactName: person.sanitized,
      contactPhone: phone.sanitized,
      contactEmail: email.sanitized,
      desiredLogin: login.sanitized,
      password: password.sanitized,
      notes: notes.sanitized,
    },
  };
}
