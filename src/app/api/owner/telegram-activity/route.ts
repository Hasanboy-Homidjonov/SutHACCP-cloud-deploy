import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import {
  deleteTelegramWebhook,
  getOwnerSession,
  getTelegramBotUsername,
  getTelegramOwnerChatId,
  getTelegramWebhookInfo,
  isTelegramBotEnabled,
  issueOwnerTelegramOtp,
  pollTelegramUpdates,
  revokeOwnerSession,
  setTelegramWebhookUrl,
  verifyOwnerOtpOrToken,
} from '@/modules/onboarding/telegram';

const OWNER_COOKIE = 'suthaccp_owner_tg';

function isHttpsRequest(req: Request): boolean {
  const xfProto = req.headers.get('x-forwarded-proto');
  if (xfProto) return xfProto.split(',')[0].trim() === 'https';
  return req.url.startsWith('https://');
}

function maskOwnerId(id: string): string {
  if (id.length <= 5) return '***';
  return `${id.slice(0, 3)}****${id.slice(-3)}`;
}

export async function GET(req: Request) {
  const cookieStore = await cookies();
  const rawSession = cookieStore.get(OWNER_COOKIE)?.value;
  const session = await getOwnerSession(rawSession);

  if (!session) {
    return NextResponse.json(
      {
        authenticated: false,
        botEnabled: isTelegramBotEnabled(),
        botUsername: getTelegramBotUsername(),
        ownerChatMask: maskOwnerId(getTelegramOwnerChatId()),
        error: 'Faqat bot egasi (Telegram ID bilan tasdiqlangan) kirishi mumkin',
      },
      { status: 401 }
    );
  }

  const webhookInfo = await getTelegramWebhookInfo();
  if (!webhookInfo?.url) {
    await pollTelegramUpdates();
  }

  const { searchParams } = new URL(req.url);
  const filterChatId = (searchParams.get('chatId') || '').trim();
  const filterType = (searchParams.get('eventType') || '').trim();
  const q = (searchParams.get('q') || '').trim();
  const limit = Math.min(Math.max(Number(searchParams.get('limit') || 80), 1), 200);
  const offset = Math.max(Number(searchParams.get('offset') || 0), 0);

  const conditions = ['is_owner = FALSE'];
  const params: unknown[] = [];
  if (filterChatId) {
    params.push(filterChatId);
    conditions.push(`chat_id = $${params.length}`);
  }
  if (filterType) {
    params.push(filterType);
    conditions.push(`event_type = $${params.length}`);
  }
  if (q) {
    params.push(`%${q}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(chat_id ILIKE ${p} OR telegram_username ILIKE ${p} OR first_name ILIKE ${p} OR last_name ILIKE ${p} OR action_text ILIKE ${p})`
    );
  }
  const whereClause = `WHERE ${conditions.join(' AND ')}`;

  const [summaryRes, usersRes, eventsRes] = await Promise.all([
    dbQuery<{
      total_events: string;
      total_starts: string;
      linked_starts: string;
      unique_users: string;
      today_events: string;
      today_users: string;
      unauthorized_attempts: string;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE is_owner = FALSE)::text AS total_events,
         COUNT(*) FILTER (WHERE event_type IN ('START', 'START_LINK') AND is_owner = FALSE)::text AS total_starts,
         COUNT(*) FILTER (WHERE event_type = 'START_LINK' AND is_owner = FALSE)::text AS linked_starts,
         COUNT(DISTINCT chat_id) FILTER (WHERE is_owner = FALSE)::text AS unique_users,
         COUNT(*) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW()) AND is_owner = FALSE)::text AS today_events,
         COUNT(DISTINCT chat_id) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW()) AND is_owner = FALSE)::text AS today_users,
         COUNT(*) FILTER (WHERE event_type = 'UNAUTHORIZED_ADMIN_ATTEMPT')::text AS unauthorized_attempts
       FROM telegram_bot_events`
    ),
    dbQuery<{
      chat_id: string;
      telegram_username: string;
      first_name: string;
      last_name: string;
      language_code: string;
      events_count: string;
      starts_count: string;
      first_seen_at: string;
      last_seen_at: string;
      last_action: string;
      last_event_type: string;
    }>(
      `SELECT
         chat_id,
         MAX(telegram_username) AS telegram_username,
         MAX(first_name) AS first_name,
         MAX(last_name) AS last_name,
         (ARRAY_AGG(language_code ORDER BY created_at DESC))[1] AS language_code,
         COUNT(*)::text AS events_count,
         COUNT(*) FILTER (WHERE event_type IN ('START', 'START_LINK'))::text AS starts_count,
         MIN(created_at)::text AS first_seen_at,
         MAX(created_at)::text AS last_seen_at,
         (ARRAY_AGG(action_text ORDER BY created_at DESC))[1] AS last_action,
         (ARRAY_AGG(event_type ORDER BY created_at DESC))[1] AS last_event_type
       FROM telegram_bot_events
       WHERE is_owner = FALSE
       GROUP BY chat_id
       ORDER BY MAX(created_at) DESC
       LIMIT 100`
    ),
    dbQuery<{
      id: string;
      chat_id: string;
      telegram_username: string;
      first_name: string;
      last_name: string;
      language_code: string;
      event_type: string;
      action_text: string;
      session_code: string;
      created_at: string;
    }>(
      `SELECT id, chat_id, telegram_username, first_name, last_name, language_code,
              event_type, action_text, session_code, created_at
       FROM telegram_bot_events
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);

  return NextResponse.json({
    authenticated: true,
    ownerChatId: session.ownerChatId,
    botUsername: getTelegramBotUsername(),
    botEnabled: isTelegramBotEnabled(),
    webhookInfo,
    summary: summaryRes.rows[0],
    users: usersRes.rows,
    events: eventsRes.rows,
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    code?: string;
    token?: string;
    mode?: 'webhook' | 'polling';
  };

  if (body.action === 'request_otp') {
    if (!isTelegramBotEnabled()) {
      return NextResponse.json({ error: 'TELEGRAM_BOT_TOKEN sozlanmagan' }, { status: 503 });
    }
    const xfHost = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
    const proto = isHttpsRequest(req) ? 'https' : 'http';
    const origin = xfHost ? `${proto}://${xfHost}` : undefined;
    const sent = await issueOwnerTelegramOtp(origin);
    if (!sent) {
      return NextResponse.json(
        { error: 'Telegram botga kod yuborilmadi. Avval @HACCPManagerBot ga /start bosganingizni tekshiring.' },
        { status: 502 }
      );
    }
    return NextResponse.json({
      ok: true,
      message: '6 xonali tasdiqlash kodi faqat sizning Telegram hisobingizga yuborildi.',
    });
  }

  if (body.action === 'verify_otp' || body.action === 'verify_token') {
    const kind = body.action === 'verify_otp' ? 'OTP' : 'WEB_LINK';
    const secret = body.action === 'verify_otp' ? body.code || '' : body.token || '';
    const verified = await verifyOwnerOtpOrToken({ kind, secret });
    if (!verified.ok || !verified.sessionToken || !verified.expiresAt) {
      return NextResponse.json(
        { error: 'Kod yoki havola yaroqsiz yoxud muddati tugagan.' },
        { status: 401 }
      );
    }
    const res = NextResponse.json({ ok: true });
    res.cookies.set(OWNER_COOKIE, verified.sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttpsRequest(req),
      path: '/',
      expires: verified.expiresAt,
    });
    return res;
  }

  if (body.action === 'set_webhook') {
    const cookieStore = await cookies();
    const session = await getOwnerSession(cookieStore.get(OWNER_COOKIE)?.value);
    if (!session) {
      return NextResponse.json({ error: 'Avtorizatsiya talab qilinadi' }, { status: 401 });
    }
    if (body.mode === 'polling') {
      await deleteTelegramWebhook();
    } else {
      const xfHost = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
      if (!xfHost || xfHost.includes('127.0.0.1') || xfHost.includes('localhost')) {
        return NextResponse.json(
          { error: 'Webhook faqat ommaviy HTTPS domenda (Railway) ulanadi.' },
          { status: 400 }
        );
      }
      const ok = await setTelegramWebhookUrl(`https://${xfHost}/api/telegram/webhook`);
      if (!ok) {
        return NextResponse.json({ error: 'Telegram setWebhook bajarilmadi' }, { status: 502 });
      }
    }
    const webhookInfo = await getTelegramWebhookInfo();
    return NextResponse.json({ ok: true, webhookInfo });
  }

  return NextResponse.json({ error: 'Noma’lum amal' }, { status: 400 });
}

export async function DELETE(req: Request) {
  const cookieStore = await cookies();
  await revokeOwnerSession(cookieStore.get(OWNER_COOKIE)?.value);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(OWNER_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsRequest(req),
    path: '/',
    maxAge: 0,
  });
  return res;
}
