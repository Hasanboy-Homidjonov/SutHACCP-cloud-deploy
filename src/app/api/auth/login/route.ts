import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { verifyPassword } from '@/modules/auth/password';
import { createSession, getClientIp, SESSION_COOKIE_NAME } from '@/modules/auth/session';
import { getDashboardPathForRole, normalizeRole } from '@/modules/auth/rbac';
import { writeAuditLog } from '@/modules/audit/service';
import { validateInternationalPhone } from '@/lib/validation/enterprise';
import { trackSiteActivityAndAlert } from '@/modules/onboarding/telegram';

function normalizePhoneDigits(raw: string): string {
  return String(raw || '').replace(/[^0-9]/g, '');
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ua = req.headers.get('user-agent') || '';
  try {
    const body = (await req.json()) as {
      loginOrEmail?: string;
      phone?: string;
      phoneCountry?: string;
      password?: string;
      mfaCode?: string;
    };
    const identifier = (body.loginOrEmail || '').trim().toLowerCase();
    const rawPhone = (body.phone || '').trim();
    const password = body.password || '';
    const isPhoneMode = Boolean(rawPhone);

    let normalizedPhoneE164 = '';
    if (isPhoneMode) {
      const phoneCheck = validateInternationalPhone(
        rawPhone,
        (body.phoneCountry as Parameters<typeof validateInternationalPhone>[1]) || 'UZ',
        true
      );
      if (!phoneCheck.valid) {
        return NextResponse.json(
          { error: phoneCheck.error || 'Telefon raqamini to‘g‘ri kiriting.' },
          { status: 400 }
        );
      }
      normalizedPhoneE164 = phoneCheck.sanitized;
      if (!identifier) {
        return NextResponse.json(
          { error: 'Xavfsizlik uchun telefon raqami bilan birga shaxsiy loginingizni ham kiriting.' },
          { status: 400 }
        );
      }
    }

    if (!identifier || !password) {
      return NextResponse.json(
        { error: 'Login/email va parol kiritilishi shart' },
        { status: 400 }
      );
    }

    const userRes = await dbQuery<{
      id: string;
      email: string;
      login: string;
      phone: string;
      full_name: string;
      password_hash: string;
      mfa_enabled: boolean;
      mfa_code_hint: string | null;
      is_active: boolean;
      is_platform_admin: boolean;
      must_change_password: boolean;
      failed_login_count: number;
      locked_until: string | null;
    }>(
      `SELECT id, email, login, phone, full_name, password_hash, mfa_enabled, mfa_code_hint,
              is_active, COALESCE(is_platform_admin, FALSE) AS is_platform_admin,
              must_change_password, failed_login_count, locked_until
       FROM users
       WHERE LOWER(login) = $1 OR LOWER(email) = $1
       LIMIT 1`,
      [identifier]
    );

    const user = userRes.rows[0];
    if (!user) {
      await writeAuditLog({
        tenantId: null,
        actorUserId: null,
        actorName: identifier,
        actorRole: 'ANONYMOUS',
        action: 'LOGIN_FAILED',
        entityType: 'session',
        entityId: identifier,
        reason: isPhoneMode ? 'Telefon/login bo‘yicha foydalanuvchi topilmadi' : 'Foydalanuvchi topilmadi',
        ipAddress: ip,
      });
      return NextResponse.json(
        { error: isPhoneMode ? 'Telefon raqami, login yoki parol noto‘g‘ri' : 'Login yoki parol noto‘g‘ri' },
        { status: 401 }
      );
    }

    if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
      return NextResponse.json(
        { error: 'Ko‘p noto‘g‘ri urinish sababli akkaunt vaqtincha bloklangan. Birozdan so‘ng urinib ko‘ring.' },
        { status: 423 }
      );
    }

    if (!user.is_active) {
      return NextResponse.json({ error: 'Foydalanuvchi akkaunti faol emas' }, { status: 403 });
    }

    if (isPhoneMode) {
      const storedDigits = normalizePhoneDigits(user.phone || '');
      const inputDigits = normalizePhoneDigits(normalizedPhoneE164);
      if (!storedDigits || storedDigits !== inputDigits) {
        const nextFails = user.failed_login_count + 1;
        const lockUntil = nextFails >= 5 ? new Date(Date.now() + 10 * 60_000).toISOString() : null;
        await dbQuery(
          `UPDATE users SET failed_login_count = $1, locked_until = $2 WHERE id = $3`,
          [nextFails, lockUntil, user.id]
        );
        await writeAuditLog({
          tenantId: null,
          actorUserId: user.id,
          actorName: user.full_name,
          actorRole: 'UNKNOWN',
          action: 'LOGIN_FAILED',
          entityType: 'user',
          entityId: user.id,
          reason: 'Telefon raqami mos kelmadi',
          ipAddress: ip,
        });
        return NextResponse.json({ error: 'Telefon raqami, login yoki parol noto‘g‘ri' }, { status: 401 });
      }
    }

    const valid = verifyPassword(password, user.password_hash);
    if (!valid) {
      const nextFails = user.failed_login_count + 1;
      const lockUntil = nextFails >= 5 ? new Date(Date.now() + 10 * 60_000).toISOString() : null;
      await dbQuery(
        `UPDATE users SET failed_login_count = $1, locked_until = $2 WHERE id = $3`,
        [nextFails, lockUntil, user.id]
      );
      await writeAuditLog({
        tenantId: null,
        actorUserId: user.id,
        actorName: user.full_name,
        actorRole: 'UNKNOWN',
        action: 'LOGIN_FAILED',
        entityType: 'user',
        entityId: user.id,
        reason: 'Noto‘g‘ri parol',
        ipAddress: ip,
      });
      return NextResponse.json(
        { error: isPhoneMode ? 'Telefon raqami, login yoki parol noto‘g‘ri' : 'Login yoki parol noto‘g‘ri' },
        { status: 401 }
      );
    }

    // Load membership (Platform Owner SUPER_ADMIN is independent from company memberships)
    const memRes = await dbQuery<{
      tenant_id: string;
      tenant_name: string;
      tenant_status: string;
      role: string;
      status: string;
      audit_starts_at: string | null;
      access_expires_at: string | null;
    }>(
      `SELECT m.tenant_id, t.name AS tenant_name, t.status AS tenant_status,
              m.role, m.status, m.audit_starts_at, m.access_expires_at
       FROM tenant_memberships m
       JOIN tenants t ON t.id = m.tenant_id
       WHERE m.user_id = $1
         AND (m.status = 'ACTIVE' OR m.role IN ('SUPER_ADMIN', 'PLATFORM_ADMIN'))
       ORDER BY CASE WHEN m.status = 'ACTIVE' THEN 0 ELSE 1 END, m.created_at ASC
       LIMIT 1`,
      [user.id]
    );

    const membership = memRes.rows[0];
    const isPlatformOwner =
      Boolean(user.is_platform_admin) ||
      (membership ? normalizeRole(membership.role) === 'SUPER_ADMIN' : false);

    if (!isPlatformOwner && !membership) {
      const blockedCheck = await dbQuery<{ status: string }>(
        `SELECT status FROM tenant_memberships WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [user.id]
      );
      if (blockedCheck.rows[0]?.status === 'BLOCKED') {
        return NextResponse.json(
          { error: 'Sizning ushbu korxonadagi akkauntingiz bloklangan. Korxona administratori bilan bog‘laning.' },
          { status: 403 }
        );
      }
      return NextResponse.json(
        { error: 'Foydalanuvchiga faol korxona a’zoligi biriktirilmagan' },
        { status: 403 }
      );
    }

    const canonicalRole = isPlatformOwner ? 'SUPER_ADMIN' : normalizeRole(membership!.role);
    if (!isPlatformOwner && membership!.tenant_status !== 'ACTIVE') {
      return NextResponse.json(
        { error: 'Korxona akkaunti bloklangan yoki hali faollashtirilmagan' },
        { status: 403 }
      );
    }
    if (!isPlatformOwner && membership?.audit_starts_at && new Date(membership.audit_starts_at).getTime() > Date.now()) {
      return NextResponse.json(
        { error: 'Auditor/tekshiruvchi kirish muddati hali boshlanmagan' },
        { status: 403 }
      );
    }
    if (!isPlatformOwner && membership?.access_expires_at && new Date(membership.access_expires_at).getTime() <= Date.now()) {
      return NextResponse.json(
        { error: 'Auditor/tekshiruvchi kirish muddati tugagan' },
        { status: 403 }
      );
    }

    // Check 2FA if enabled
    if (user.mfa_enabled) {
      const code = (body.mfaCode || '').trim();
      const expected = user.mfa_code_hint || '202600';
      if (!code) {
        return NextResponse.json(
          { mfaRequired: true, message: 'Ikki bosqichli tasdiqlash kodini kiriting' },
          { status: 200 }
        );
      }
      if (code !== expected) {
        return NextResponse.json({ error: '2FA tasdiqlash kodi noto‘g‘ri' }, { status: 401 });
      }
    }

    await dbQuery(`UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = $1`, [user.id]);

    const resolvedTenantId = isPlatformOwner ? (membership?.tenant_id ?? null) : membership!.tenant_id;
    const resolvedTenantName = isPlatformOwner ? 'Platforma boshqaruvi' : membership!.tenant_name;

    if (user.must_change_password) {
      return NextResponse.json({
        ok: false,
        mustChangePassword: true,
        login: user.login,
        fullName: user.full_name,
        tenantName: resolvedTenantName,
        role: canonicalRole,
      });
    }

    const { rawToken, expiresAt } = await createSession({
      userId: user.id,
      activeTenantId: resolvedTenantId,
      mfaVerified: true,
      ipAddress: ip,
      userAgent: ua,
    });

    await writeAuditLog({
      tenantId: resolvedTenantId,
      actorUserId: user.id,
      actorName: user.full_name,
      actorRole: canonicalRole,
      action: 'LOGIN_SUCCESS',
      entityType: 'session',
      entityId: user.id,
      ipAddress: ip,
    });

    const cookieHeader = req.headers.get('cookie') || '';
    const vidMatch = cookieHeader.match(/(?:^|;\s*)sh_vid=([^;]+)/);
    await trackSiteActivityAndAlert({
      visitorId: vidMatch?.[1] || ip || user.id,
      eventType: 'LOGIN',
      path: getDashboardPathForRole(canonicalRole),
      ipAddress: ip,
      userAgent: ua,
      userId: user.id,
      userLogin: user.login,
      userName: user.full_name,
      userRole: canonicalRole,
      tenantName: resolvedTenantName,
      sendAlert: true,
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
        tenantId: resolvedTenantId ?? '',
        tenantName: resolvedTenantName,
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
      { error: err instanceof Error ? err.message : 'Kirishda xatolik yuz berdi' },
      { status: 500 }
    );
  }
}
