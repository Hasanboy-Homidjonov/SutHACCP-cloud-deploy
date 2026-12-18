import { NextResponse } from 'next/server';
import { revokeSessionByToken, SESSION_COOKIE_NAME, requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function POST(req: Request) {
  const authCheck = await requireApiAuth(req);
  const cookieHeader = req.headers.get('cookie') || '';
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE_NAME}=([^;]+)`));
  const rawToken = match ? decodeURIComponent(match[1]) : undefined;

  if (rawToken) {
    await revokeSessionByToken(rawToken);
  }

  if (authCheck.ok) {
    await writeAuditLog({
      tenantId: authCheck.auth.tenantId,
      actorUserId: authCheck.auth.userId,
      actorName: authCheck.auth.fullName,
      actorRole: authCheck.auth.role,
      action: 'LOGOUT',
      entityType: 'session',
      entityId: authCheck.auth.sessionId,
      ipAddress: getClientIp(req),
    });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, '', { path: '/', maxAge: 0 });
  return res;
}
