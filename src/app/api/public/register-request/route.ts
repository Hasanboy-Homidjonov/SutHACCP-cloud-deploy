import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { writeAuditLog } from '@/modules/audit/service';
import { getClientIp } from '@/modules/auth/session';
import { hashPassword } from '@/modules/auth/password';
import {
  getTelegramBotUsername,
  getTelegramChatLang,
  isTelegramBotEnabled,
  notifyPlatformAdminsNewRegistration,
  notifyTelegramRequestReceived,
  syncTelegramVerifications,
} from '@/modules/onboarding/telegram';
import {
  REGISTRATION_SUCCESS_MESSAGE,
  validateRegistrationPayload,
} from '@/lib/validation/enterprise';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      companyName?: string;
      stirCode?: string;
      contactName?: string;
      contactPhone?: string;
      contactCountry?: string;
      contactEmail?: string;
      desiredLogin?: string;
      password?: string;
      telegramSessionCode?: string;
      notes?: string;
    };

    const validation = validateRegistrationPayload(body);
    if (!validation.ok) {
      const firstError = Object.values(validation.fieldErrors)[0] || 'Kiritilgan ma’lumotlarni tekshiring.';
      return NextResponse.json(
        { error: firstError, fieldErrors: validation.fieldErrors },
        { status: 422 }
      );
    }

    const { companyName, stirCode, contactName, contactPhone, contactEmail, desiredLogin, password, notes } =
      validation.data;

    // 1. Check duplicate STIR
    const existingTenant = await dbQuery<{ id: string }>(
      `SELECT id FROM tenants WHERE stir_code = $1 LIMIT 1`,
      [stirCode]
    );
    if (existingTenant.rows[0]) {
      return NextResponse.json(
        {
          error: 'Ushbu STIR raqami bilan korxona tizimda allaqachon ro‘yxatdan o‘tgan.',
          fieldErrors: {
            stirCode: 'Ushbu STIR raqami bilan korxona allaqachon ro‘yxatdan o‘tgan.',
          },
        },
        { status: 409 }
      );
    }

    const existingStirReq = await dbQuery<{ id: string }>(
      `SELECT id FROM registration_requests
       WHERE stir_code = $1 AND status IN ('PENDING', 'APPROVED')
       LIMIT 1`,
      [stirCode]
    );
    if (existingStirReq.rows[0]) {
      return NextResponse.json(
        {
          error: 'Ushbu STIR raqami bo‘yicha faol ro‘yxatdan o‘tish so‘rovi allaqachon mavjud.',
          fieldErrors: {
            stirCode: 'Ushbu STIR raqami bo‘yicha faol so‘rov allaqachon yuborilgan.',
          },
        },
        { status: 409 }
      );
    }

    // 2. Check duplicate Login across active users AND pending/approved registration requests
    const existingLoginUser = await dbQuery<{ id: string }>(
      `SELECT id FROM users WHERE LOWER(login) = $1 LIMIT 1`,
      [desiredLogin]
    );
    if (existingLoginUser.rows[0]) {
      return NextResponse.json(
        {
          error: 'Ushbu login bilan korxona tizimda allaqachon ro‘yxatdan o‘tgan. Boshqa login kiriting.',
          fieldErrors: {
            desiredLogin: 'Ushbu login band. Boshqa login tanlang.',
          },
        },
        { status: 409 }
      );
    }

    const existingLoginReq = await dbQuery<{ id: string }>(
      `SELECT id FROM registration_requests
       WHERE LOWER(desired_login) = $1 AND status IN ('PENDING', 'APPROVED')
       LIMIT 1`,
      [desiredLogin]
    );
    if (existingLoginReq.rows[0]) {
      return NextResponse.json(
        {
          error: 'Ushbu login bo‘yicha faol ariza allaqachon yuborilgan. Boshqa login kiriting.',
          fieldErrors: {
            desiredLogin: 'Ushbu login bo‘yicha faol ariza mavjud.',
          },
        },
        { status: 409 }
      );
    }

    // 3. Check duplicate Email
    const existingEmailUser = await dbQuery<{ id: string }>(
      `SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1`,
      [contactEmail]
    );
    if (existingEmailUser.rows[0]) {
      return NextResponse.json(
        {
          error: 'Ushbu email manzili tizimda allaqachon ro‘yxatdan o‘tgan.',
          fieldErrors: {
            contactEmail: 'Ushbu email allaqachon band qilingan.',
          },
        },
        { status: 409 }
      );
    }

    const existingEmailReq = await dbQuery<{ id: string }>(
      `SELECT id FROM registration_requests
       WHERE LOWER(contact_email) = $1 AND status IN ('PENDING', 'APPROVED')
       LIMIT 1`,
      [contactEmail]
    );
    if (existingEmailReq.rows[0]) {
      return NextResponse.json(
        {
          error: 'Ushbu email manzili bo‘yicha faol so‘rov allaqachon yuborilgan.',
          fieldErrors: {
            contactEmail: 'Ushbu email bo‘yicha faol so‘rov mavjud.',
          },
        },
        { status: 409 }
      );
    }

    // 4. Verify Telegram bot /start connection
    const sessionCode = (body.telegramSessionCode || '').trim();
    const botEnabled = isTelegramBotEnabled();
    let telegramChatId = '';
    let telegramUsername = '';
    let telegramVerified = false;

    if (sessionCode) {
      const tgState = await syncTelegramVerifications(sessionCode);
      if (tgState?.verified && tgState.chatId) {
        telegramVerified = true;
        telegramChatId = tgState.chatId;
        telegramUsername = tgState.telegramUsername;
      }
    }

    if (botEnabled && !telegramVerified) {
      return NextResponse.json(
        {
          error: `Avval @${getTelegramBotUsername()} Telegram botiga kirib Start tugmasini bosing (xabarlar va ruxsat shu bot orqali yuboriladi).`,
          fieldErrors: {
            telegram: 'Telegram botga ulanish tasdiqlanmagan. Botga kirib Start tugmasini bosing.',
          },
        },
        { status: 422 }
      );
    }

    const tgLang = telegramChatId ? await getTelegramChatLang(telegramChatId) : 'uz';
    const hashedPassword = hashPassword(password);

    const res = await dbQuery<{ id: string }>(
      `INSERT INTO registration_requests (
         company_name, stir_code, contact_name, contact_phone, contact_email, notes,
         desired_login, password_hash, telegram_chat_id, telegram_username,
         telegram_session_code, telegram_verified, telegram_lang
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
      [
        companyName,
        stirCode,
        contactName,
        contactPhone,
        contactEmail,
        notes,
        desiredLogin,
        hashedPassword,
        telegramChatId,
        telegramUsername,
        sessionCode,
        telegramVerified,
        tgLang,
      ]
    );

    await writeAuditLog({
      tenantId: null,
      actorUserId: null,
      actorName: contactName,
      actorRole: 'PUBLIC_APPLICANT',
      action: 'TENANT_REGISTRATION_REQUESTED',
      entityType: 'registration_request',
      entityId: res.rows[0].id,
      newValue: { companyName, stirCode, desiredLogin, telegramVerified, tgLang },
      ipAddress: getClientIp(req),
    });

    if (telegramVerified && telegramChatId) {
      const tgNotice = await notifyTelegramRequestReceived(telegramChatId, {
        companyName,
        stirCode,
        desiredLogin,
      });
      if (tgNotice.lang !== tgLang) {
        await dbQuery(`UPDATE registration_requests SET telegram_lang = $1 WHERE id = $2`, [
          tgNotice.lang,
          res.rows[0].id,
        ]);
      }
    }

    void notifyPlatformAdminsNewRegistration({
      companyName,
      stirCode,
      contactName,
      contactEmail,
      desiredLogin,
    }).catch(() => undefined);

    return NextResponse.json(
      {
        ok: true,
        requestId: res.rows[0].id,
        message: REGISTRATION_SUCCESS_MESSAGE,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Ro‘yxatdan o‘tishda xatolik' },
      { status: 500 }
    );
  }
}
