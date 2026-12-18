import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { writeAuditLog } from '@/modules/audit/service';
import { getClientIp } from '@/modules/auth/session';
import { validateEmail } from '@/lib/validation/enterprise';
import { sendAndRecordEmail } from '@/modules/onboarding/email';

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { email?: string };
  const email = (body.email || '').trim().toLowerCase();
  const emCheck = validateEmail(email, true);
  if (!emCheck.valid) {
    return NextResponse.json({ error: emCheck.error || 'To‘g‘ri email manzilini kiriting' }, { status: 400 });
  }

  const userRes = await dbQuery<{
    id: string;
    full_name: string;
    login: string;
    email: string;
    tenant_id: string | null;
  }>(
    `SELECT u.id, u.full_name, u.login, u.email, m.tenant_id
     FROM users u
     LEFT JOIN tenant_memberships m ON m.user_id = u.id AND m.status = 'ACTIVE'
     WHERE LOWER(u.email) = $1 AND u.is_active = TRUE
     ORDER BY m.created_at ASC
     LIMIT 1`,
    [email]
  );

  const userRow = userRes.rows[0];
  if (userRow) {
    const requestCode = crypto.randomBytes(3).toString('hex').toUpperCase();
    const subject = 'SutHACCP IoT — Parolni tiklash so‘rovi';
    const messageBody =
      `Assalomu alaykum, ${userRow.full_name}! Sizning (${userRow.login}) akkauntingiz uchun parolni tiklash so‘rovi qabul qilindi. ` +
      `Murojaat kodi: ${requestCode}. Xavfsizlik siyosatiga ko‘ra korxona administratoriga xabar yuborildi — ` +
      `tasdiqlangandan so‘ng yangi vaqtinchalik parol email manzilingizga yuboriladi.`;

    await sendAndRecordEmail(null, {
      tenantId: userRow.tenant_id,
      recipientUserId: userRow.id,
      recipientEmail: userRow.email,
      recipientName: userRow.full_name,
      subject,
      loginPreview: userRow.login,
      messageBody,
    });

    if (userRow.tenant_id) {
      await dbQuery(
        `INSERT INTO notifications (
           tenant_id, target_role, severity, title, body, entity_type, entity_id,
           created_by_name, created_by_role
         ) VALUES ($1, 'COMPANY_ADMIN', 'WARNING', $2, $3, 'system', $4, $5, 'Tizim')`,
        [
          userRow.tenant_id,
          'Parolni tiklash so‘rovi',
          `${userRow.full_name} (${userRow.login}) parolni tiklash so‘rovini yubordi. Kod: ${requestCode}`,
          userRow.id,
          userRow.full_name,
        ]
      );
    }

    await writeAuditLog({
      tenantId: userRow.tenant_id,
      actorUserId: userRow.id,
      actorName: userRow.full_name,
      actorRole: 'USER',
      action: 'PASSWORD_RESET_REQUESTED',
      entityType: 'user',
      entityId: userRow.id,
      reason: `Murojaat kodi: ${requestCode}`,
      ipAddress: getClientIp(req),
    });
  } else {
    await writeAuditLog({
      tenantId: null,
      actorUserId: null,
      actorName: email,
      actorRole: 'ANONYMOUS',
      action: 'PASSWORD_RESET_REQUESTED',
      entityType: 'user',
      entityId: email,
      ipAddress: getClientIp(req),
    });
  }

  return NextResponse.json({
    ok: true,
    message:
      'Agar ushbu email tizimda mavjud bo‘lsa, parolni tiklash bo‘yicha tasdiq xabari email manzilingizga hamda korxona administratoriga yuborildi.',
  });
}
