import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { DbClient } from '@/db/client';

const UPLOAD_ROOT = path.resolve(process.cwd(), process.env.UPLOAD_DIR || '.data/uploads', 'onboarding');

export function generateTempPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const special = '!@#$%';
  const all = upper + lower + digits + special;

  const chars = [
    upper[crypto.randomInt(upper.length)],
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    digits[crypto.randomInt(digits.length)],
    special[crypto.randomInt(special.length)],
  ];
  while (chars.length < 10) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function buildLoginHandle(firstName: string, suffix = ''): string {
  const clean = firstName
    .toLowerCase()
    .replace(/[o‘g‘']/g, (m) => (m === 'o‘' ? 'o' : m === 'g‘' ? 'g' : ''))
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 12) || 'xodim';
  const tail = suffix ? `_${suffix.replace(/[^a-z0-9]/gi, '').slice(0, 6).toLowerCase()}` : `_${crypto.randomInt(100, 999)}`;
  return `${clean}${tail}`;
}

export function buildOnboardingSmsText(params: {
  fullName: string;
  tenantName: string;
  roleTitle: string;
  login: string;
  tempPassword: string;
}): string {
  return (
    `SutHACCP: ${params.fullName}, siz '${params.tenantName}' platformasiga ${params.roleTitle} sifatida qo‘shildingiz! ` +
    `Login: ${params.login}, Parol: ${params.tempPassword}. ` +
    `Tizimga kirish: suthaccp.uz/login. Xavfsizlik uchun birinchi kirishda parolni o‘zgartiring.`
  );
}

export async function recordSimulatedSms(
  tx: DbClient,
  params: {
    tenantId: string | null;
    recipientUserId: string | null;
    recipientPhone: string;
    recipientName: string;
    loginPreview: string;
    messageBody: string;
  }
): Promise<string> {
  const res = await tx.query<{ id: string }>(
    `INSERT INTO sms_outbox (
       tenant_id, recipient_user_id, recipient_phone, recipient_name,
       sender_id, login_preview, message_body, delivery_status
     ) VALUES ($1, $2, $3, $4, 'SutHACCP', $5, $6, 'SENT_SIMULATED')
     RETURNING id`,
    [
      params.tenantId,
      params.recipientUserId,
      params.recipientPhone,
      params.recipientName,
      params.loginPreview,
      params.messageBody,
    ]
  );
  return res.rows[0].id;
}

const ALLOWED_EXTS = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp']);

export async function saveOnboardingFile(file: File | null, prefix: string): Promise<{ path: string; name: string }> {
  if (!file || file.size === 0) return { path: '', name: '' };
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Fayl hajmi 10 MB dan oshmasligi kerak');
  }
  const ext = path.extname(file.name).toLowerCase();
  if (!ALLOWED_EXTS.has(ext)) {
    throw new Error('Faqat PDF, JPG, PNG yoki WEBP fayllar yuklanadi');
  }
  fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
  const safeName = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  const fullPath = path.join(UPLOAD_ROOT, safeName);
  const bytes = Buffer.from(await file.arrayBuffer());
  fs.writeFileSync(fullPath, bytes);
  return { path: safeName, name: file.name };
}
