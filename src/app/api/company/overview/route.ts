import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth } from '@/modules/auth/session';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, ['company.manage', 'users.view']);
  if (!check.ok) return check.response;
  const { auth } = check;

  if (auth.role === 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'Korxona administratori paneliga ruxsat yo‘q' }, { status: 403 });
  }

  const [usersRes, sitesRes, linesRes, devRes, recentLogsRes] = await Promise.all([
    dbQuery<{ total: number; active: number; blocked: number }>(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
         COUNT(*) FILTER (WHERE status = 'BLOCKED')::int AS blocked
       FROM tenant_memberships WHERE tenant_id = $1`,
      [auth.tenantId]
    ),
    dbQuery<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM sites WHERE tenant_id = $1`,
      [auth.tenantId]
    ),
    dbQuery<{ total: number; active: number }>(
      `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE is_active = TRUE)::int AS active
       FROM lines WHERE tenant_id = $1`,
      [auth.tenantId]
    ),
    dbQuery<{ total: number; online: number; offline: number }>(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE comm_status = 'ONLINE')::int AS online,
         COUNT(*) FILTER (WHERE comm_status = 'OFFLINE')::int AS offline
       FROM iot_devices WHERE tenant_id = $1`,
      [auth.tenantId]
    ),
    dbQuery(
      `SELECT id::text, actor_name, actor_role, action, entity_type, reason, created_at
       FROM audit_logs
       WHERE tenant_id = $1
         AND action IN (
           'USER_INVITED', 'ROLE_CHANGED', 'USER_STATUS_OR_SCOPE_CHANGED',
           'TENANT_PROFILE_UPDATED', 'IOT_DEVICE_REGISTERED', 'IOT_DEVICE_CALIBRATION_UPDATED',
           'BACKUP_SNAPSHOT_CREATED', 'TASK_ASSIGNED', 'ALERT_BROADCAST',
           'LOGIN_SUCCESS', 'LOGIN_FAILED'
         )
       ORDER BY id DESC
       LIMIT 15`,
      [auth.tenantId]
    ),
  ]);

  return NextResponse.json({
    metrics: {
      totalUsers: usersRes.rows[0]?.total ?? 0,
      activeUsers: usersRes.rows[0]?.active ?? 0,
      blockedUsers: usersRes.rows[0]?.blocked ?? 0,
      sitesCount: sitesRes.rows[0]?.total ?? 0,
      linesTotal: linesRes.rows[0]?.total ?? 0,
      linesActive: linesRes.rows[0]?.active ?? 0,
      devicesTotal: devRes.rows[0]?.total ?? 0,
      devicesOnline: devRes.rows[0]?.online ?? 0,
      devicesOffline: devRes.rows[0]?.offline ?? 0,
    },
    recentAdminLogs: recentLogsRes.rows,
  });
}
