import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';
import { hasPermission, normalizeRole } from '@/modules/auth/rbac';

const ALLOWED_COMPANY_ROLES = [
  'COMPANY_ADMIN',
  'DIRECTOR',
  'HACCP_MANAGER',
  'LAB_STAFF',
  'OPERATOR',
  'AUDITOR',
] as const;

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const check = await requireApiAuth(req, ['users.update', 'users.block', 'roles.manage']);
  if (!check.ok) return check.response;
  const { auth } = check;
  const { id } = await context.params;

  const body = (await req.json()) as {
    role?: string;
    status?: 'ACTIVE' | 'BLOCKED';
    assignedLineIds?: string[];
    assignedStage?: string;
    auditStartsAt?: string | null;
    accessExpiresAt?: string | null;
    auditScope?: string;
  };

  if (body.role !== undefined) {
    if (!hasPermission(auth.role, 'roles.manage')) {
      return NextResponse.json({ error: 'Rollarni o‘zgartirish ruxsati yo‘q' }, { status: 403 });
    }
    const rawUpper = body.role.toUpperCase().trim();
    if (rawUpper === 'SUPER_ADMIN' || rawUpper === 'PLATFORM_ADMIN') {
      return NextResponse.json(
        { error: 'Korxona administratori SUPER_ADMIN rolini biriktira olmaydi' },
        { status: 403 }
      );
    }
    const canonical = normalizeRole(body.role);
    if (!ALLOWED_COMPANY_ROLES.includes(canonical as (typeof ALLOWED_COMPANY_ROLES)[number])) {
      return NextResponse.json({ error: 'Noto‘g‘ri rol tanlandi' }, { status: 400 });
    }
    body.role = canonical;
  }

  if (body.status !== undefined && !hasPermission(auth.role, 'users.block')) {
    return NextResponse.json({ error: 'Foydalanuvchini bloklash ruxsati yo‘q' }, { status: 403 });
  }
  if (id === auth.userId && body.status === 'BLOCKED') {
    return NextResponse.json(
      { error: 'O‘zingizning faol akkauntingizni bloklashingiz mumkin emas' },
      { status: 400 }
    );
  }

  const prevRes = await dbQuery<{
    role: string;
    status: string;
    assigned_line_ids: string[];
    audit_starts_at: string | null;
    access_expires_at: string | null;
    is_platform_admin: boolean;
  }>(
    `SELECT m.role, m.status, m.assigned_line_ids, m.audit_starts_at, m.access_expires_at,
            COALESCE(u.is_platform_admin, FALSE) AS is_platform_admin
     FROM tenant_memberships m
     JOIN users u ON u.id = m.user_id
     WHERE m.tenant_id = $1 AND m.user_id = $2
     LIMIT 1`,
    [auth.tenantId, id]
  );
  const prev = prevRes.rows[0];
  if (!prev) {
    return NextResponse.json({ error: 'Foydalanuvchi ushbu korxonada topilmadi' }, { status: 404 });
  }
  if (
    prev.is_platform_admin ||
    prev.role === 'SUPER_ADMIN' ||
    prev.role === 'PLATFORM_ADMIN'
  ) {
    return NextResponse.json(
      { error: 'Platforma egasi akkauntini korxona darajasida o‘zgartirish mumkin emas' },
      { status: 403 }
    );
  }

  const nextRole = body.role || prev.role;
  const nextAuditStarts =
    body.auditStartsAt !== undefined
      ? body.auditStartsAt
      : nextRole !== 'AUDITOR' && prev.role === 'AUDITOR'
        ? null
        : prev.audit_starts_at;
  const nextAccessExpires =
    body.accessExpiresAt !== undefined
      ? body.accessExpiresAt
      : nextRole !== 'AUDITOR' && prev.role === 'AUDITOR'
        ? null
        : prev.access_expires_at;

  await dbQuery(
    `UPDATE tenant_memberships
     SET role = COALESCE($1, role),
         status = COALESCE($2, status),
         assigned_line_ids = COALESCE($3::uuid[], assigned_line_ids),
         assigned_stage = COALESCE($4, assigned_stage),
         audit_starts_at = $5::timestamptz,
         access_expires_at = $6::timestamptz,
         audit_scope = COALESCE($7, audit_scope)
     WHERE tenant_id = $8 AND user_id = $9`,
    [
      body.role || null,
      body.status || null,
      body.assignedLineIds ?? null,
      body.assignedStage ?? null,
      nextAuditStarts,
      nextAccessExpires,
      body.auditScope ?? null,
      auth.tenantId,
      id,
    ]
  );

  // Immediately revoke existing sessions if blocked or role changed so stale permissions cannot persist
  if (body.status === 'BLOCKED' || (body.role && body.role !== prev.role)) {
    await dbQuery(`UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [id]);
  }

  await writeAuditLog({
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.fullName,
    actorRole: auth.role,
    action: body.role && body.role !== prev.role ? 'ROLE_CHANGED' : 'USER_STATUS_OR_SCOPE_CHANGED',
    entityType: 'user',
    entityId: id,
    previousValue: prev,
    newValue: body,
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true });
}
