import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import nodemailer from 'nodemailer';
import type { DbClient } from '@/db/client';
import { dbQuery } from '@/db/client';

const UPLOAD_ROOT = path.resolve(process.cwd(), process.env.UPLOAD_DIR || '.data/uploads', 'onboarding');

type MailTransporter = ReturnType<typeof nodemailer.createTransport>;

let cachedTransporterKey = '';
let cachedTransporter: MailTransporter | null = null;

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

function getPooledTransporter(): MailTransporter | null {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  if (!host || !user || !pass) return null;

  const port = Number(process.env.SMTP_PORT || 587);
  const key = `${host}|${port}|${user}|${pass}`;
  if (cachedTransporter && cachedTransporterKey === key) {
    return cachedTransporter;
  }
  cachedTransporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    pool: true,
    maxConnections: 3,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
    auth: { user, pass },
  });
  cachedTransporterKey = key;
  return cachedTransporter;
}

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
  const clean =
    firstName
      .toLowerCase()
      .replace(/[o‘g‘']/g, (m) => (m === 'o‘' ? 'o' : m === 'g‘' ? 'g' : ''))
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 12) || 'xodim';
  const tail = suffix
    ? `_${suffix.replace(/[^a-z0-9]/gi, '').slice(0, 6).toLowerCase()}`
    : `_${crypto.randomInt(100, 999)}`;
  return `${clean}${tail}`;
}

export function buildOnboardingEmailContent(params: {
  fullName: string;
  tenantName: string;
  roleTitle: string;
  login: string;
  password: string;
  usedSelfPassword?: boolean;
  mustChangePassword?: boolean;
}): { subject: string; bodyText: string; maskedText: string } {
  const subject = `SutHACCP IoT — '${params.tenantName}' tizimiga kirish ma’lumotlari`;
  const passLine = params.usedSelfPassword
    ? "Ro‘yxatdan o‘tishda o‘zingiz yaratgan parol"
    : params.password;
  const maskedPass = params.usedSelfPassword ? passLine : '•••••••• (yaratilganda yuborilgan)';
  const changeHint = params.mustChangePassword
    ? 'Xavfsizlik uchun birinchi kirishda parolni almashtiring.'
    : 'Endi to‘g‘ridan-to‘g‘ri ushbu login va parol bilan tizimga kirishingiz mumkin.';
  const bodyText =
    `Assalomu alaykum, ${params.fullName}! ` +
    `Siz '${params.tenantName}' korxonasining SutHACCP IoT platformasiga ${params.roleTitle} sifatida qo‘shildingiz. ` +
    `Login: ${params.login} | Parol: ${passLine}. ${changeHint}`;
  const maskedText =
    `Assalomu alaykum, ${params.fullName}! ` +
    `Siz '${params.tenantName}' korxonasining SutHACCP IoT platformasiga ${params.roleTitle} sifatida qo‘shildingiz. ` +
    `Login: ${params.login} | Parol: ${maskedPass}. ${changeHint}`;
  return { subject, bodyText, maskedText };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildHtmlEmail(subject: string, text: string): string {
  return `
    <div style="font-family:Segoe UI,Arial,sans-serif;background:#f8fafc;padding:24px;color:#0f172a">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:24px">
        <div style="font-size:14px;font-weight:700;color:#042c53;margin-bottom:8px">SutHACCP IoT Platformasi</div>
        <h2 style="font-size:18px;margin:0 0 12px 0;color:#0f172a">${escapeHtml(subject)}</h2>
        <p style="font-size:14px;line-height:1.6;color:#334155;white-space:pre-line;margin:0">${escapeHtml(text)}</p>
        <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0 12px 0"/>
        <div style="font-size:12px;color:#64748b">O‘zbekiston sut va sut mahsulotlari korxonalari uchun HACCP &amp; IoT monitoring tizimi.</div>
      </div>
    </div>
  `.trim();
}

async function tryDeliverViaSmtp(
  toEmail: string,
  subject: string,
  text: string
): Promise<{ delivered: boolean; error?: string }> {
  const transporter = getPooledTransporter();
  if (!transporter || !toEmail.includes('@')) {
    return { delivered: false };
  }

  try {
    const user = process.env.SMTP_USER?.trim() || 'no-reply@suthaccp.uz';
    await transporter.sendMail({
      from: process.env.SMTP_FROM?.trim() || `"SutHACCP IoT" <${user}>`,
      to: toEmail,
      subject,
      text,
      html: buildHtmlEmail(subject, text),
    });
    return { delivered: true };
  } catch (err) {
    return {
      delivered: false,
      error: err instanceof Error ? err.message.slice(0, 140) : 'SMTP ulanish xatosi',
    };
  }
}

export async function sendAndRecordEmail(
  txOrNull: DbClient | null,
  params: {
    tenantId: string | null;
    recipientUserId: string | null;
    recipientEmail: string;
    recipientName: string;
    subject: string;
    loginPreview?: string;
    messageBody: string;
    storedBody?: string;
  }
): Promise<{
  id: string;
  deliveryStatus: 'SENT_SMTP' | 'SENT_LOGGED';
  deliveryError?: string;
}> {
  const smtpRes = await tryDeliverViaSmtp(
    params.recipientEmail,
    params.subject,
    params.messageBody
  );
  const status = smtpRes.delivered ? 'SENT_SMTP' : 'SENT_LOGGED';
  const runner: DbClient = txOrNull ?? { query: dbQuery };

  const res = await runner.query<{ id: string }>(
    `INSERT INTO email_outbox (
       tenant_id, recipient_user_id, recipient_email, recipient_name,
       subject, login_preview, message_body, delivery_status
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      params.tenantId,
      params.recipientUserId,
      params.recipientEmail,
      params.recipientName,
      params.subject,
      params.loginPreview || params.recipientEmail,
      params.storedBody ?? params.messageBody,
      status,
    ]
  );

  return {
    id: res.rows[0].id,
    deliveryStatus: status,
    deliveryError: smtpRes.error,
  };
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
  await fs.promises.mkdir(UPLOAD_ROOT, { recursive: true });
  const safeName = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  const fullPath = path.join(UPLOAD_ROOT, safeName);
  const bytes = Buffer.from(await file.arrayBuffer());
  await fs.promises.writeFile(fullPath, bytes);
  return { path: safeName, name: file.name };
}
