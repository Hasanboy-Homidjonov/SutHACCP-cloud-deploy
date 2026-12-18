import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth } from '@/modules/auth/session';
import { syncDeviceHealthAlerts } from '@/modules/iot/service';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'dashboard.view');
  if (!check.ok) return check.response;
  const { auth } = check;

  if (auth.role === 'SUPER_ADMIN') {
    return NextResponse.json(
      { error: 'Platforma administratori korxona operatsion dashboardiga kirmaydi' },
      { status: 403 }
    );
  }

  await syncDeviceHealthAlerts(auth.tenantId);

  const isOp = auth.role === 'OPERATOR';
  const opLines = auth.assignedLineIds;

  const [cpRes, monRes, devRes, iotRes, calRes, taskRes, notifRes, trendRes] = await Promise.all([
    dbQuery<{ active_cp: number; ccp_count: number; oprp_count: number }>(
      `SELECT
         COUNT(*)::int AS active_cp,
         COUNT(*) FILTER (WHERE cp.cp_type = 'CCP')::int AS ccp_count,
         COUNT(*) FILTER (WHERE cp.cp_type = 'OPRP')::int AS oprp_count
       FROM control_points cp
       JOIN haccp_plan_versions p ON p.id = cp.plan_version_id
       WHERE cp.tenant_id = $1 AND cp.is_active = TRUE AND p.status = 'APPROVED'`,
      [auth.tenantId]
    ),
    dbQuery<{ today_total: number; today_normal: number; today_critical: number }>(
      `SELECT
         COUNT(*)::int AS today_total,
         COUNT(*) FILTER (WHERE result_status = 'NORMAL')::int AS today_normal,
         COUNT(*) FILTER (WHERE result_status = 'CRITICAL')::int AS today_critical
       FROM monitoring_records
       WHERE tenant_id = $1 AND is_superseded = FALSE AND measured_at >= DATE_TRUNC('day', NOW())
         AND ($2::boolean = FALSE OR recorded_by = $3::uuid)`,
      [auth.tenantId, isOp, auth.userId]
    ),
    dbQuery<{ open_count: number; critical_open: number }>(
      `SELECT
         COUNT(*) FILTER (WHERE d.status != 'CLOSED')::int AS open_count,
         COUNT(*) FILTER (WHERE d.status != 'CLOSED' AND d.severity = 'CRITICAL')::int AS critical_open
       FROM deviations d
       LEFT JOIN iot_devices dev ON dev.id = d.device_id
       WHERE d.tenant_id = $1
         AND ($2::boolean = FALSE OR (COALESCE(array_length($3::uuid[], 1), 0) > 0 AND dev.line_id = ANY($3::uuid[])))`,
      [auth.tenantId, isOp, opLines]
    ),
    dbQuery<{ total: number; online: number; offline: number }>(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE comm_status = 'ONLINE')::int AS online,
         COUNT(*) FILTER (WHERE comm_status = 'OFFLINE')::int AS offline
       FROM iot_devices
       WHERE tenant_id = $1
         AND ($2::boolean = FALSE OR (COALESCE(array_length($3::uuid[], 1), 0) > 0 AND line_id = ANY($3::uuid[])))`,
      [auth.tenantId, isOp, opLines]
    ),
    dbQuery<{ due_or_overdue: number }>(
      `SELECT COUNT(*)::int AS due_or_overdue
       FROM iot_devices
       WHERE tenant_id = $1
         AND next_calibration_due_at IS NOT NULL
         AND next_calibration_due_at <= NOW() + INTERVAL '14 days'
         AND ($2::boolean = FALSE OR (COALESCE(array_length($3::uuid[], 1), 0) > 0 AND line_id = ANY($3::uuid[])))`,
      [auth.tenantId, isOp, opLines]
    ),
    dbQuery<{ overdue_tasks: number }>(
      `SELECT COUNT(*)::int AS overdue_tasks
       FROM verifications
       WHERE tenant_id = $1 AND status != 'COMPLETED' AND scheduled_date <= CURRENT_DATE`,
      [auth.tenantId]
    ),
    dbQuery(
      `SELECT n.id, n.severity, n.title, n.body, n.entity_type, n.entity_id,
              (n.is_read OR nr.read_at IS NOT NULL) AS is_read, n.created_at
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
         )
       ORDER BY n.created_at DESC LIMIT 8`,
      [auth.tenantId, auth.userId, auth.role]
    ),
    dbQuery(
      `SELECT d.id AS device_id, d.device_code, d.name, d.metric, d.unit, d.last_value::float8,
              d.last_seen_at, d.comm_status, d.integration_mode, d.next_calibration_due_at,
              cp.cp_code, cp.critical_min::float8, cp.critical_max::float8
       FROM iot_devices d
       LEFT JOIN control_points cp ON cp.id = d.control_point_id
       WHERE d.tenant_id = $1
         AND ($2::boolean = FALSE OR (COALESCE(array_length($3::uuid[], 1), 0) > 0 AND d.line_id = ANY($3::uuid[])))
       ORDER BY d.created_at ASC`,
      [auth.tenantId, isOp, opLines]
    ),
  ]);

  return NextResponse.json({
    kpis: {
      activeControlPoints: cpRes.rows[0]?.active_cp ?? 0,
      ccpCount: cpRes.rows[0]?.ccp_count ?? 0,
      oprpCount: cpRes.rows[0]?.oprp_count ?? 0,
      todayMonitoringTotal: monRes.rows[0]?.today_total ?? 0,
      todayMonitoringNormal: monRes.rows[0]?.today_normal ?? 0,
      todayMonitoringCritical: monRes.rows[0]?.today_critical ?? 0,
      openDeviations: devRes.rows[0]?.open_count ?? 0,
      criticalOpenDeviations: devRes.rows[0]?.critical_open ?? 0,
      totalDevices: iotRes.rows[0]?.total ?? 0,
      onlineDevices: iotRes.rows[0]?.online ?? 0,
      offlineDevices: iotRes.rows[0]?.offline ?? 0,
      calibrationDueDevices: calRes.rows[0]?.due_or_overdue ?? 0,
      overdueTasks: taskRes.rows[0]?.overdue_tasks ?? 0,
    },
    notifications: notifRes.rows,
    devices: trendRes.rows,
  });
}
