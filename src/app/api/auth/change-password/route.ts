import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { hashPassword, verifyPassword } from '@/modules/auth/password';
import { createSession, getClientIp, SESSION_COOKIE_NAME } from '@/modules/auth/session';
import { getDashboardPathForRole, normalizeRole } from '@/modules/auth/rbac';
import { writeAuditLog } from '@/modules/audit/service';

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ua = req.headers.get('user-agent') || '';
  try {
    const body = (await req.json()) as {
      loginOrEmail?: string;
      temporaryPassword?: string;
      newPassword?: string;
      acceptRules?: boolean;
    };

    const identifier = (body.loginOrEmail || '').trim().toLowerCase();
    const tempPass = body.temporaryPassword || '';
    const newPass = body.newPassword || '';

    if (!identifier || !tempPass || !newPass) {
      return NextResponse.json(
        { error: 'Login, vaqtinchalik parol va yangi parol kiritilishi shart' },
        { status: 400 }
      );
    }
    if (!body.acceptRules) {
      return NextResponse.json(
        { error: 'Tizim qoidalari va HACCP yo‘riqnomalarini qabul qilish majburiy' },
        { status: 400 }
      );
    }
    if (newPass.length < 8) {
      return NextResponse.json(
        { error: 'Yangi parol kamida 8 ta belgidan iborat bo‘lishi kerak' },
        { status: 400 }
      );
    }
    if (newPass === tempPass) {
      return NextResponse.json(
        { error: 'Yangi parol vaqtinchalik paroldan farqli bo‘lishi shart' },
        { status: 400 }
      );
    }

    const userRes = await dbQuery<{
      id: string;
      email: string;
      login: string;
      full_name: string;
      password_hash: string;
      is_active: boolean;
    }>(
      `SELECT id, email, login, full_name, password_hash, is_active
       FROM users
       WHERE LOWER(login) = $1 OR LOWER(email) = $1
       LIMIT 1`,
      [identifier]
    );
    const user = userRes.rows[0];
    if (!user || !user.is_active || !verifyPassword(tempPass, user.password_hash)) {
      return NextResponse.json(
        { error: 'Login yoki vaqtinchalik parol noto‘g‘ri' },
        { status: 401 }
      );
    }

    const memRes = await dbQuery<{
      tenant_id: string;
      tenant_name: string;
      tenant_status: string;
      role: string;
    }>(
      `SELECT t.id AS tenant_id, t.name AS tenant_name, t.status AS tenant_status, m.role
       FROM tenant_memberships m
       JOIN tenants t ON t.id = m.tenant_id
       WHERE m.user_id = $1 AND m.status = 'ACTIVE'
       ORDER BY m.created_at ASC
       LIMIT 1`,
      [user.id]
    );
    const membership = memRes.rows[0];
    const canonicalRole = membership ? normalizeRole(membership.role) : null;
    if (!membership || !canonicalRole || (canonicalRole !== 'SUPER_ADMIN' && membership.tenant_status !== 'ACTIVE')) {
      return NextResponse.json({ error: 'Korxona a’zoligi faol emas' }, { status: 403 });
    }

    await dbQuery(
      `UPDATE users
       SET password_hash = $1,
           must_change_password = FALSE,
           accepted_rules_at = COALESCE(accepted_rules_at, NOW()),
           failed_login_count = 0,
           locked_until = NULL
       WHERE id = $2`,
      [hashPassword(newPass), user.id]
    );

    const { rawToken, expiresAt } = await createSession({
      userId: user.id,
      activeTenantId: membership.tenant_id,
      mfaVerified: true,
      ipAddress: ip,
      userAgent: ua,
    });

    await writeAuditLog({
      tenantId: membership.tenant_id,
      actorUserId: user.id,
      actorName: user.full_name,
      actorRole: membership.role,
      action: 'PASSWORD_CHANGED_FIRST_LOGIN',
      entityType: 'user',
      entityId: user.id,
      reason: 'Birinchi kirishda vaqtinchalik parol yangilandi',
      ipAddress: ip,
    });

    const res = NextResponse.json({
      ok: true,
      token: rawToken,
      dashboardPath: getDashboardPathForRole(canonicalRole),
      user: {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        login: user.login,
        role: canonicalRole,
        tenantId: membership.tenant_id,
        tenantName: membership.tenant_name,
      },
    });

    res.cookies.set(SESSION_COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      expires: expiresAt,
      secure: process.env.NODE_ENV === 'production',
    });

    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Parolni yangilashda xatolik' },
      { status: 500 }
    );
  }
}
