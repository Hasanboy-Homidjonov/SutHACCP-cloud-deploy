import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { generateOpaqueToken, sha256Hex } from './password';
import {
  hasAnyPermission,
  normalizeRole,
  type AnyPermission,
  type Role,
} from './rbac';

export const SESSION_COOKIE_NAME = 'haccp_session';
const SESSION_TTL_HOURS = 12;

export interface AuthContext {
  sessionId: string;
  userId: string;
  email: string;
  login: string;
  fullName: string;
  mfaEnabled: boolean;
  mfaVerified: boolean;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  tenantStatus: string;
  tenantTimezone: string;
  role: Role;
  assignedLineIds: string[];
  assignedStage: string;
  auditStartsAt: string | null;
  accessExpiresAt: string | null;
  auditScope: string;
}

export async function createSession(params: {
  userId: string;
  activeTenantId: string | null;
  mfaVerified: boolean;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

  await dbQuery(
    `INSERT INTO sessions (user_id, active_tenant_id, token_hash, mfa_verified, ip_address, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      params.userId,
      params.activeTenantId,
      tokenHash,
      params.mfaVerified,
      params.ipAddress ?? '',
      params.userAgent ?? '',
      expiresAt.toISOString(),
    ]
  );

  return { rawToken, expiresAt };
}

export async function revokeSessionByToken(rawToken: string): Promise<void> {
  const tokenHash = sha256Hex(rawToken);
  await dbQuery(
    `UPDATE sessions SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL`,
    [tokenHash]
  );
}

export async function getAuthContextFromToken(rawToken: string | undefined): Promise<AuthContext | null> {
  if (!rawToken) return null;
  const tokenHash = sha256Hex(rawToken);

  const res = await dbQuery<{
    session_id: string;
    user_id: string;
    email: string;
    login: string;
    full_name: string;
    mfa_enabled: boolean;
    mfa_verified: boolean;
    user_active: boolean;
    is_platform_admin: boolean;
    tenant_id: string | null;
    tenant_name: string | null;
    tenant_slug: string | null;
    tenant_status: string | null;
    tenant_timezone: string | null;
    role: string | null;
    assigned_line_ids: string[] | null;
    assigned_stage: string | null;
    membership_status: string | null;
    audit_starts_at: string | null;
    access_expires_at: string | null;
    audit_scope: string | null;
  }>(
    `SELECT
       s.id AS session_id,
       u.id AS user_id,
       u.email,
       u.login,
       u.full_name,
       u.mfa_enabled,
       s.mfa_verified,
       u.is_active AS user_active,
       COALESCE(u.is_platform_admin, FALSE) AS is_platform_admin,
       t.id AS tenant_id,
       t.name AS tenant_name,
       t.slug AS tenant_slug,
       t.status AS tenant_status,
       t.timezone AS tenant_timezone,
       m.role,
       m.assigned_line_ids,
       COALESCE(m.assigned_stage, '') AS assigned_stage,
       m.status AS membership_status,
       m.audit_starts_at,
       m.access_expires_at,
       COALESCE(m.audit_scope, '') AS audit_scope
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     LEFT JOIN tenants t ON t.id = s.active_tenant_id
     LEFT JOIN tenant_memberships m ON m.user_id = u.id AND m.tenant_id = t.id
     WHERE s.token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > NOW()
     LIMIT 1`,
    [tokenHash]
  );

  const row = res.rows[0];
  if (!row) return null;
  if (!row.user_active) return null;

  const isPlatformOwner =
    Boolean(row.is_platform_admin) ||
    (row.role ? normalizeRole(row.role) === 'SUPER_ADMIN' : false);

  if (isPlatformOwner) {
    return {
      sessionId: row.session_id,
      userId: row.user_id,
      email: row.email,
      login: row.login,
      fullName: row.full_name,
      mfaEnabled: row.mfa_enabled,
      mfaVerified: row.mfa_verified,
      tenantId: row.tenant_id ?? '',
      tenantName: 'Platforma boshqaruvi',
      tenantSlug: row.tenant_slug ?? 'platform',
      tenantStatus: 'ACTIVE',
      tenantTimezone: row.tenant_timezone ?? 'Asia/Tashkent',
      role: 'SUPER_ADMIN',
      assignedLineIds: [],
      assignedStage: '',
      auditStartsAt: null,
      accessExpiresAt: null,
      auditScope: '',
    };
  }

  if (!row.tenant_id || !row.role || row.membership_status !== 'ACTIVE') return null;

  const role = normalizeRole(row.role);
  if (row.tenant_status !== 'ACTIVE') return null;

  const nowMs = Date.now();
  if (row.audit_starts_at && new Date(row.audit_starts_at).getTime() > nowMs) {
    return null;
  }
  if (row.access_expires_at && new Date(row.access_expires_at).getTime() <= nowMs) {
    return null;
  }

  return {
    sessionId: row.session_id,
    userId: row.user_id,
    email: row.email,
    login: row.login,
    fullName: row.full_name,
    mfaEnabled: row.mfa_enabled,
    mfaVerified: row.mfa_verified,
    tenantId: row.tenant_id,
    tenantName: row.tenant_name ?? '',
    tenantSlug: row.tenant_slug ?? '',
    tenantStatus: row.tenant_status ?? '',
    tenantTimezone: row.tenant_timezone ?? 'Asia/Tashkent',
    role,
    assignedLineIds: row.assigned_line_ids ?? [],
    assignedStage: row.assigned_stage ?? '',
    auditStartsAt: row.audit_starts_at,
    accessExpiresAt: row.access_expires_at,
    auditScope: row.audit_scope ?? '',
  };
}

export async function getServerAuthContext(): Promise<AuthContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getAuthContextFromToken(token);
}

export async function requireApiAuth(
  req: Request,
  permission?: AnyPermission | AnyPermission[]
): Promise<{ ok: true; auth: AuthContext } | { ok: false; response: NextResponse }> {
  // Support Bearer token for API test scripts or standard cookie for browser
  const authHeader = req.headers.get('authorization');
  let rawToken: string | undefined;
  if (authHeader?.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
  } else {
    const cookieHeader = req.headers.get('cookie') || '';
    const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE_NAME}=([^;]+)`));
    if (match) rawToken = decodeURIComponent(match[1]);
  }

  const auth = await getAuthContextFromToken(rawToken);
  if (!auth) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Autentifikatsiya talab qilinadi', code: 'UNAUTHORIZED' },
        { status: 401 }
      ),
    };
  }

  if (!auth.mfaVerified) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Ikki bosqichli tasdiqlash (2FA) tugallanmagan', code: 'MFA_REQUIRED' },
        { status: 403 }
      ),
    };
  }

  if (permission) {
    const requiredList = Array.isArray(permission) ? permission : [permission];
    if (!hasAnyPermission(auth.role, requiredList)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Ushbu amal uchun ruxsat mavjud emas', code: 'FORBIDDEN' },
          { status: 403 }
        ),
      };
    }
  }

  return { ok: true, auth };
}

export function getClientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return req.headers.get('x-real-ip') || '127.0.0.1';
}
