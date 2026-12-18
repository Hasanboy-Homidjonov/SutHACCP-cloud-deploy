import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth } from '@/modules/auth/session';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'reports:read');
  if (!check.ok) return check.response;
  const { auth } = check;

  const url = new URL(req.url);
  const days = Math.min(Math.max(Number(url.searchParams.get('days') || 30), 1), 365);
  const fromIso = new Date(Date.now() - days * 86400_000).toISOString();
  const isLabOnly = auth.role === 'LAB_STAFF';

  const [monitoringByJournal, deviationsByStatus, batchCounts, iotStats, labStats] = await Promise.all([
    isLabOnly
      ? Promise.resolve({ rows: [] })
      : dbQuery(
          `SELECT journal_type,
                  COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE result_status = 'NORMAL')::int AS normal_count,
                  COUNT(*) FILTER (WHERE result_status = 'WARNING')::int AS warning_count,
                  COUNT(*) FILTER (WHERE result_status = 'CRITICAL')::int AS critical_count
           FROM monitoring_records
           WHERE tenant_id = $1 AND is_superseded = FALSE AND measured_at >= $2::timestamptz
           GROUP BY journal_type
           ORDER BY journal_type ASC`,
          [auth.tenantId, fromIso]
        ),
    isLabOnly
      ? Promise.resolve({ rows: [] })
      : dbQuery(
          `SELECT status, severity, COUNT(*)::int AS count
           FROM deviations
           WHERE tenant_id = $1 AND detected_at >= $2::timestamptz
           GROUP BY status, severity
           ORDER BY status, severity`,
          [auth.tenantId, fromIso]
        ),
    isLabOnly
      ? Promise.resolve({ rows: [] })
      : dbQuery(
          `SELECT status, COUNT(*)::int AS count
           FROM production_batches
           WHERE tenant_id = $1 AND started_at >= $2::timestamptz
           GROUP BY status`,
          [auth.tenantId, fromIso]
        ),
    isLabOnly
      ? Promise.resolve({ rows: [] })
      : dbQuery(
          `SELECT d.device_code, d.name, d.comm_status, d.integration_mode,
                  COUNT(r.id)::int AS readings_count,
                  COUNT(r.id) FILTER (WHERE r.status = 'CRITICAL')::int AS critical_count,
                  COUNT(r.id) FILTER (WHERE r.is_buffered_late = TRUE)::int AS buffered_late_count
           FROM iot_devices d
           LEFT JOIN iot_readings r ON r.device_id = d.id AND r.tenant_id = d.tenant_id AND r.measured_at >= $2::timestamptz
           WHERE d.tenant_id = $1
           GROUP BY d.id, d.device_code, d.name, d.comm_status, d.integration_mode
           ORDER BY d.device_code`,
          [auth.tenantId, fromIso]
        ),
    dbQuery(
      `SELECT test_type,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE passed = TRUE)::int AS passed_count,
              COUNT(*) FILTER (WHERE passed = FALSE)::int AS failed_count
       FROM lab_tests
       WHERE tenant_id = $1 AND tested_at >= $2::timestamptz
       GROUP BY test_type
       ORDER BY test_type ASC`,
      [auth.tenantId, fromIso]
    ),
  ]);

  return NextResponse.json({
    periodDays: days,
    fromIso,
    monitoringByJournal: monitoringByJournal.rows,
    deviationsByStatus: deviationsByStatus.rows,
    batchCounts: batchCounts.rows,
    iotStats: iotStats.rows,
    labStats: labStats.rows,
  });
}
