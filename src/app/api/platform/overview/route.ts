import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth } from '@/modules/auth/session';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'platform.manage');
  if (!check.ok) return check.response;

  const [
    tenantStatsRes,
    userStatsRes,
    subStatsRes,
    reqStatsRes,
    recentTenantsRes,
    platformLogsRes,
    growthRes,
    plansRes,
    subsRes,
  ] = await Promise.all([
    dbQuery<{ total: number; active: number; blocked: number }>(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
         COUNT(*) FILTER (WHERE status = 'BLOCKED')::int AS blocked
       FROM tenants`
    ),
    dbQuery<{ total: number; active: number }>(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE is_active = TRUE)::int AS active
       FROM users`
    ),
    dbQuery<{ active_subs: number; trial_subs: number }>(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active_subs,
         COUNT(*) FILTER (WHERE status = 'TRIAL')::int AS trial_subs
       FROM tenant_subscriptions`
    ),
    dbQuery<{ pending_requests: number }>(
      `SELECT COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending_requests FROM registration_requests`
    ),
    dbQuery(
      `SELECT id, name, stir_code, region, status, email, created_at
       FROM tenants ORDER BY created_at DESC LIMIT 8`
    ),
    dbQuery(
      `SELECT id::text, actor_name, actor_role, action, entity_type, entity_id, reason, created_at
       FROM audit_logs
       WHERE action LIKE 'TENANT_%' OR action LIKE 'LOGIN_%' OR action LIKE 'PLATFORM_%' OR action LIKE 'SUBSCRIPTION_%'
       ORDER BY id DESC LIMIT 20`
    ),
    dbQuery<{ day: string; count: number }>(
      `SELECT TO_CHAR(DATE_TRUNC('day', created_at), 'YYYY-MM-DD') AS day, COUNT(*)::int AS count
       FROM tenants
       GROUP BY 1
       ORDER BY 1 ASC
       LIMIT 14`
    ),
    dbQuery(
      `SELECT id, code, name, price_monthly_uzs, max_users, max_devices, is_active, created_at
       FROM subscription_plans ORDER BY price_monthly_uzs ASC`
    ),
    dbQuery(
      `SELECT ts.id, ts.tenant_id, t.name AS tenant_name, sp.code AS plan_code, sp.name AS plan_name,
              ts.status, ts.starts_at, ts.ends_at
       FROM tenant_subscriptions ts
       JOIN tenants t ON t.id = ts.tenant_id
       JOIN subscription_plans sp ON sp.id = ts.plan_id
       ORDER BY ts.created_at DESC
       LIMIT 100`
    ),
  ]);

  const mem = process.memoryUsage();
  return NextResponse.json({
    metrics: {
      totalTenants: tenantStatsRes.rows[0]?.total ?? 0,
      activeTenants: tenantStatsRes.rows[0]?.active ?? 0,
      blockedTenants: tenantStatsRes.rows[0]?.blocked ?? 0,
      totalUsers: userStatsRes.rows[0]?.total ?? 0,
      activeUsers: userStatsRes.rows[0]?.active ?? 0,
      activeSubscriptions: subStatsRes.rows[0]?.active_subs ?? 0,
      pendingRequests: reqStatsRes.rows[0]?.pending_requests ?? 0,
      rssMb: Math.round(mem.rss / 1024 / 1024),
      heapMb: Math.round(mem.heapUsed / 1024 / 1024),
    },
    recentTenants: recentTenantsRes.rows,
    platformLogs: platformLogsRes.rows,
    growthSeries: growthRes.rows,
    plans: plansRes.rows,
    subscriptions: subsRes.rows,
  });
}
