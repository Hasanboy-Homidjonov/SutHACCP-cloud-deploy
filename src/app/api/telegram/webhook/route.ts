import { NextResponse } from 'next/server';
import {
  isTelegramBotEnabled,
  processTelegramUpdate,
  type TelegramUpdate,
} from '@/modules/onboarding/telegram';

export async function POST(req: Request) {
  if (!isTelegramBotEnabled()) {
    return NextResponse.json({ ok: false, error: 'Telegram bot sozlanmagan' }, { status: 503 });
  }

  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (secret) {
    const headerSecret = req.headers.get('x-telegram-bot-api-secret-token')?.trim();
    if (headerSecret !== secret) {
      return NextResponse.json({ ok: false, error: 'Noto‘g‘ri webhook kaliti' }, { status: 403 });
    }
  }

  const update = (await req.json().catch(() => null)) as TelegramUpdate | null;
  if (!update || typeof update.update_id !== 'number') {
    return NextResponse.json({ ok: false, error: 'Yaroqsiz Telegram update' }, { status: 400 });
  }

  await processTelegramUpdate(update, { fromWebhook: true });
  return NextResponse.json({ ok: true });
}
