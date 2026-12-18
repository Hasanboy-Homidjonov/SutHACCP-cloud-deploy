import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth } from '@/modules/auth/session';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'platform:manage');
  if (!check.ok) return check.response;

  const [countsRes, explainIotRes, explainMonRes] = await Promise.all([
    dbQuery<{ iot_count: number; mon_count: number; audit_count: number; dev_count: number }>(
      `SELECT
         (SELECT COUNT(*)::int FROM iot_readings) AS iot_count,
         (SELECT COUNT(*)::int FROM monitoring_records) AS mon_count,
         (SELECT COUNT(*)::int FROM audit_logs) AS audit_count,
         (SELECT COUNT(*)::int FROM deviations) AS dev_count`
    ),
    dbQuery<{ 'QUERY PLAN': string }>(
      `EXPLAIN ANALYZE
       SELECT id, value, status, measured_at
       FROM iot_readings
       WHERE tenant_id = (SELECT id FROM tenants LIMIT 1)
         AND device_id = (SELECT id FROM iot_devices LIMIT 1)
       ORDER BY measured_at DESC, id DESC
       LIMIT 40`
    ),
    dbQuery<{ 'QUERY PLAN': string }>(
      `EXPLAIN ANALYZE
       SELECT id, journal_type, value, result_status, measured_at
       FROM monitoring_records
       WHERE tenant_id = (SELECT id FROM tenants LIMIT 1)
       ORDER BY measured_at DESC, id DESC
       LIMIT 30`
    ),
  ]);

  return NextResponse.json({
    counts: countsRes.rows[0],
    explainIot: explainIotRes.rows.map((r) => r['QUERY PLAN']),
    explainMonitoring: explainMonRes.rows.map((r) => r['QUERY PLAN']),
  });
}
