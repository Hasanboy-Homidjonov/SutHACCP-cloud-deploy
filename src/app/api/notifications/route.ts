import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth } from '@/modules/auth/session';
import { ROLE_LABELS_UZ, getDashboardPathForRole, type Role } from '@/modules/auth/rbac';
import { notifyTenantTelegramAlert } from '@/modules/onboarding/telegram';

function resolveNotificationHref(entityType: string, role: Role): string {
  const t = (entityType || '').toLowerCase();
  if (t === 'operator_task') {
    if (role === 'OPERATOR') return '/operator/dashboard';
    if (role === 'LAB_STAFF') return '/laboratory/dashboard';
    if (role === 'COMPANY_ADMIN') return '/company/dashboard';
    if (role === 'DIRECTOR') return '/director/dashboard';
    return '/haccp/dashboard';
  }
  if (t === 'deviation') {
    if (role === 'OPERATOR') return '/operator/dashboard';
    if (role === 'COMPANY_ADMIN') return '/iot';
    return '/deviations';
  }
  if (t === 'monitoring_record') return role === 'COMPANY_ADMIN' ? '/company/dashboard' : '/monitoring/manual';
  if (t === 'haccp_plan_version') return role === 'DIRECTOR' ? '/director/dashboard' : '/haccp/ccp';
  if (t === 'lab_test') return '/documents';
  if (t === 'registration_request') return '/settings';
  return getDashboardPathForRole(role);
}

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'notifications.view');
  if (!check.ok) return check.response;
  const { auth } = check;

  if (auth.role === 'SUPER_ADMIN') {
    const reqs = await dbQuery<{
      id: string;
      company_name: string;
      stir_code: string;
      contact_name: string;
      created_at: string;
    }>(
      `SELECT id, company_name, stir_code, contact_name, created_at
       FROM registration_requests
       WHERE status = 'PENDING'
       ORDER BY created_at DESC
       LIMIT 15`
    );
    const notifications = reqs.rows.map((r) => ({
      id: r.id,
      severity: 'INFO',
      title: 'Yangi korxona ro‘yxatdan o‘tish so‘rovi',
      body: `${r.company_name} (STIR: ${r.stir_code}) • Mas’ul: ${r.contact_name}`,
      href: '/settings',
      is_read: false,
      created_at: r.created_at,
    }));
    return NextResponse.json({
      notifications,
      unreadCount: notifications.length,
    });
  }

  const rowsRes = await dbQuery<{
    id: string;
    severity: string;
    title: string;
    body: string;
    entity_type: string;
    entity_id: string;
    is_read: boolean;
    created_by_name: string;
    created_by_role: string;
    created_at: string;
  }>(
    `SELECT n.id, n.severity, n.title, n.body, n.entity_type, n.entity_id,
            (n.is_read OR nr.read_at IS NOT NULL) AS is_read,
            n.created_by_name, n.created_by_role, n.created_at
     FROM notifications n
     LEFT JOIN notification_reads nr ON nr.notification_id = n.id AND nr.user_id = $2::uuid
     WHERE n.tenant_id = $1
       AND (
         n.user_id = $2::uuid
         OR (
           n.user_id IS NULL AND (
             n.target_role = $3
             OR ($3 = 'COMPANY_ADMIN' AND n.target_role = 'TENANT_ADMIN')
             OR n.target_role = 'ALL'
             OR n.target_role IS NULL
             OR n.target_role = ''
           )
         )
         OR (
           n.user_id IS NOT NULL AND n.target_role IN ($3, 'ALL')
         )
       )
     ORDER BY (n.is_read OR nr.read_at IS NOT NULL) ASC, n.created_at DESC
     LIMIT 25`,
    [auth.tenantId, auth.userId, auth.role]
  );

  const unreadRes = await dbQuery<{ c: number }>(
    `SELECT COUNT(*)::int AS c
     FROM notifications n
     LEFT JOIN notification_reads nr ON nr.notification_id = n.id AND nr.user_id = $2::uuid
     WHERE n.tenant_id = $1
       AND n.is_read = FALSE
       AND nr.read_at IS NULL
       AND (
         n.user_id = $2::uuid
         OR (
           n.user_id IS NULL AND (
             n.target_role = $3
             OR ($3 = 'COMPANY_ADMIN' AND n.target_role = 'TENANT_ADMIN')
             OR n.target_role = 'ALL'
             OR n.target_role IS NULL
             OR n.target_role = ''
           )
         )
         OR (
           n.user_id IS NOT NULL AND n.target_role IN ($3, 'ALL')
         )
       )`,
    [auth.tenantId, auth.userId, auth.role]
  );

  const notifications = rowsRes.rows.map((n) => ({
    ...n,
    href: resolveNotificationHref(n.entity_type, auth.role),
  }));

  return NextResponse.json({
    notifications,
    unreadCount: unreadRes.rows[0]?.c ?? 0,
  });
}

export async function PATCH(req: Request) {
  const check = await requireApiAuth(req, 'notifications.view');
  if (!check.ok) return check.response;
  const { auth } = check;

  if (auth.role === 'AUDITOR' || auth.role === 'SUPER_ADMIN') {
    return NextResponse.json({ ok: true });
  }

  const body = (await req.json().catch(() => ({}))) as { id?: string; markAll?: boolean };
  if (body.markAll) {
    await dbQuery(
      `INSERT INTO notification_reads (notification_id, user_id)
       SELECT n.id, $2::uuid
       FROM notifications n
       WHERE n.tenant_id = $1
         AND (
           n.user_id = $2::uuid
           OR (
             n.user_id IS NULL AND (
               n.target_role = $3
               OR ($3 = 'COMPANY_ADMIN' AND n.target_role = 'TENANT_ADMIN')
               OR n.target_role = 'ALL'
               OR n.target_role IS NULL
               OR n.target_role = ''
             )
           )
         )
       ON CONFLICT (notification_id, user_id) DO NOTHING`,
      [auth.tenantId, auth.userId, auth.role]
    );
    await dbQuery(
      `UPDATE notifications SET is_read = TRUE WHERE tenant_id = $1 AND user_id = $2::uuid AND is_read = FALSE`,
      [auth.tenantId, auth.userId]
    );
    return NextResponse.json({ ok: true });
  }

  if (body.id) {
    await dbQuery(
      `INSERT INTO notification_reads (notification_id, user_id)
       SELECT n.id, $2::uuid
       FROM notifications n
       WHERE n.id = $1::uuid AND n.tenant_id = $3
       ON CONFLICT (notification_id, user_id) DO NOTHING`,
      [body.id, auth.userId, auth.tenantId]
    );
    await dbQuery(
      `UPDATE notifications SET is_read = TRUE WHERE id = $1::uuid AND tenant_id = $2 AND user_id = $3::uuid`,
      [body.id, auth.tenantId, auth.userId]
    );
  }
  return NextResponse.json({ ok: true });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'notifications.view');
  if (!check.ok) return check.response;
  const { auth } = check;

  if (auth.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'Korxona ichidagi topshiriqlar uchun /api/tasks ishlating' }, { status: 403 });
  }

  const body = (await req.json()) as {
    tenantId?: string;
    severity?: 'INFO' | 'WARNING' | 'CRITICAL';
    title?: string;
    message?: string;
  };
  const title = (body.title || '').trim();
  const message = (body.message || '').trim();
  if (!title || !message) {
    return NextResponse.json({ error: 'Sarlavha va xabar matni majburiy' }, { status: 400 });
  }

  const severity: 'INFO' | 'WARNING' | 'CRITICAL' =
    body.severity === 'CRITICAL' || body.severity === 'WARNING' ? body.severity : 'INFO';

  const tenants = body.tenantId
    ? [{ id: body.tenantId }]
    : (
        await dbQuery<{ id: string }>(`SELECT id FROM tenants WHERE status = 'ACTIVE'`)
      ).rows;

  for (const tRow of tenants) {
    await dbQuery(
      `INSERT INTO notifications (
         tenant_id, target_role, severity, title, body, entity_type, created_by_name, created_by_role
       ) VALUES ($1, 'COMPANY_ADMIN', $2, $3, $4, 'announcement', $5, $6)`,
      [
        tRow.id,
        severity,
        `Platforma xabarnomasi: ${title}`,
        message,
        auth.fullName,
        ROLE_LABELS_UZ[auth.role],
      ]
    );
    if (severity === 'CRITICAL' || severity === 'WARNING') {
      void notifyTenantTelegramAlert(tRow.id, { severity, title, body: message }).catch(() => undefined);
    }
  }

  return NextResponse.json({ ok: true, count: tenants.length }, { status: 201 });
}
