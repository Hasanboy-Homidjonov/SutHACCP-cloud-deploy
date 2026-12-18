import { NextResponse } from 'next/server';
import {
  getTelegramBotUsername,
  isTelegramBotEnabled,
  syncTelegramVerifications,
} from '@/modules/onboarding/telegram';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const code = (searchParams.get('code') || '').trim();
  if (!code || !/^reg_[a-f0-9]{8,32}$/i.test(code)) {
    return NextResponse.json({ error: 'Yaroqsiz sessiya kodi' }, { status: 400 });
  }

  const state = await syncTelegramVerifications(code);
  if (!state) {
    return NextResponse.json({ error: 'Sessiya topilmadi' }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    enabled: isTelegramBotEnabled(),
    botUsername: getTelegramBotUsername(),
    sessionCode: state.sessionCode,
    verified: state.verified,
    chatId: state.verified ? state.chatId : '',
    telegramUsername: state.telegramUsername,
    firstName: state.firstName,
    lang: state.lang,
  });
}
