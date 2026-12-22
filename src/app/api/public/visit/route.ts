import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { getAuthContextFromToken, getClientIp, SESSION_COOKIE_NAME } from '@/modules/auth/session';
import { trackSiteActivityAndAlert } from '@/modules/onboarding/telegram';

const VISITOR_COOKIE = 'sh_vid';

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      path?: string;
      screenSize?: string;
      timezone?: string;
    };
    const path = String(body.path || '/').slice(0, 200);
    if (path.startsWith('/api')) {
      return new NextResponse(null, { status: 204 });
    }

    const cookieStore = await cookies();
    const existingVid = cookieStore.get(VISITOR_COOKIE)?.value?.trim();
    const visitorId = existingVid || crypto.randomUUID();

    const sessionToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const auth = sessionToken ? await getAuthContextFromToken(sessionToken).catch(() => null) : null;

    const recentRes = await dbQuery<{ path: string; created_at: string }>(
      `SELECT path, created_at
       FROM site_visit_events
       WHERE visitor_id = $1
         AND created_at > NOW() - INTERVAL '30 minutes'
       ORDER BY created_at DESC
       LIMIT 1`,
      [visitorId]
    ).catch(() => ({ rows: [] as Array<{ path: string; created_at: string }> }));

    const isNewSession = recentRes.rows.length === 0;
    const lastPath = recentRes.rows[0]?.path;

    if (isNewSession || lastPath !== path) {
      await trackSiteActivityAndAlert({
        visitorId,
        eventType: isNewSession ? 'VISIT' : 'PAGE_VIEW',
        path,
        ipAddress: getClientIp(req),
        userAgent: req.headers.get('user-agent') || '',
        screenSize: typeof body.screenSize === 'string' ? body.screenSize : '',
        timezone: typeof body.timezone === 'string' ? body.timezone : '',
        userId: auth?.userId ?? null,
        userLogin: auth?.login ?? '',
        userName: auth?.fullName ?? '',
        userRole: auth?.role ?? '',
        tenantName: auth?.tenantName ?? '',
        sendAlert: isNewSession,
      });
    }

    const res = new NextResponse(null, { status: 204 });
    if (!existingVid) {
      const xfProto = req.headers.get('x-forwarded-proto');
      const isHttps = xfProto ? xfProto.split(',')[0].trim() === 'https' : req.url.startsWith('https://');
      res.cookies.set(VISITOR_COOKIE, visitorId, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 30,
        secure: isHttps,
      });
    }
    return res;
  } catch {
    return new NextResponse(null, { status: 204 });
  }
}
