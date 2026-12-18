import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { getTelegramBotUsername, isTelegramBotEnabled } from '@/modules/onboarding/telegram';

export async function POST() {
  const botUsername = getTelegramBotUsername();
  const enabled = isTelegramBotEnabled();
  const sessionCode = `reg_${crypto.randomBytes(6).toString('hex')}`;

  await dbQuery(
    `INSERT INTO telegram_verifications (session_code) VALUES ($1)`,
    [sessionCode]
  );

  return NextResponse.json({
    ok: true,
    enabled,
    botUsername,
    sessionCode,
    startUrl: `https://t.me/${botUsername}?start=${sessionCode}`,
  });
}
