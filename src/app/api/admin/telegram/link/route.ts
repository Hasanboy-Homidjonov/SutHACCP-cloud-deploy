import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth } from '@/modules/auth/session';
import {
  getTelegramBotUsername,
  isTelegramBotEnabled,
  syncTelegramVerifications,
} from '@/modules/onboarding/telegram';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'notifications.view');
  if (!check.ok) return check.response;
  const { auth } = check;

  const userRes = await dbQuery<{ telegram_chat_id: string; telegram_username: string }>(
    `SELECT telegram_chat_id, telegram_username FROM users WHERE id = $1 LIMIT 1`,
    [auth.userId]
  );
  const tenantRes =
    auth.role === 'COMPANY_ADMIN'
      ? await dbQuery<{ telegram_chat_id: string; telegram_username: string }>(
          `SELECT telegram_chat_id, telegram_username FROM tenants WHERE id = $1 LIMIT 1`,
          [auth.tenantId]
        )
      : { rows: [] as Array<{ telegram_chat_id: string; telegram_username: string }> };

  const uRow = userRes.rows[0];
  const tRow = tenantRes.rows[0];
  const chatId = (uRow?.telegram_chat_id || tRow?.telegram_chat_id || '').trim();
  const username = (uRow?.telegram_username || tRow?.telegram_username || '').trim();

  return NextResponse.json({
    enabled: isTelegramBotEnabled(),
    botUsername: getTelegramBotUsername(),
    linked: Boolean(chatId),
    telegramUsername: username,
  });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'notifications.view');
  if (!check.ok) return check.response;
  const { auth } = check;

  const body = (await req.json().catch(() => ({}))) as { sessionCode?: string };
  const code = (body.sessionCode || '').trim();
  if (!code) {
    return NextResponse.json({ error: 'Sessiya kodi majburiy' }, { status: 400 });
  }

  const tgState = await syncTelegramVerifications(code);
  if (!tgState || !tgState.verified || !tgState.chatId) {
    return NextResponse.json({ ok: true, linked: false });
  }

  await dbQuery(
    `UPDATE users SET telegram_chat_id = $1, telegram_username = $2 WHERE id = $3`,
    [tgState.chatId, tgState.telegramUsername, auth.userId]
  );
  if (auth.role === 'COMPANY_ADMIN') {
    await dbQuery(
      `UPDATE tenants SET telegram_chat_id = $1, telegram_username = $2, telegram_lang = $3 WHERE id = $4`,
      [tgState.chatId, tgState.telegramUsername, tgState.lang, auth.tenantId]
    );
  }

  return NextResponse.json({
    ok: true,
    linked: true,
    telegramUsername: tgState.telegramUsername,
    lang: tgState.lang,
  });
}

export async function DELETE(req: Request) {
  const check = await requireApiAuth(req, 'notifications.view');
  if (!check.ok) return check.response;
  const { auth } = check;

  await dbQuery(
    `UPDATE users SET telegram_chat_id = '', telegram_username = '' WHERE id = $1`,
    [auth.userId]
  );
  return NextResponse.json({ ok: true, linked: false });
}
