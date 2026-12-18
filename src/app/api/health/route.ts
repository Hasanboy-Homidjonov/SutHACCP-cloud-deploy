import { NextResponse } from 'next/server';
import { dbQuery, getDbStats } from '@/db/client';

export async function GET() {
  const started = Date.now();
  try {
    await dbQuery('SELECT 1 AS ok');
    const poolStats = getDbStats();
    const mem = process.memoryUsage();
    const backupRes = await dbQuery<{
      id: string;
      status: string;
      created_at: string;
      size_bytes: number;
    }>(`SELECT id, status, created_at, size_bytes FROM backup_runs ORDER BY created_at DESC LIMIT 1`);

    const iotLagRes = await dbQuery<{ offline_count: number; total_devices: number }>(
      `SELECT
         COUNT(*) FILTER (WHERE comm_status = 'OFFLINE')::int AS offline_count,
         COUNT(*)::int AS total_devices
       FROM iot_devices`
    );

    return NextResponse.json({
      status: 'ok',
      timestampUtc: new Date().toISOString(),
      dbLatencyMs: Date.now() - started,
      database: poolStats,
      memoryMb: {
        rss: Math.round(mem.rss / 1024 / 1024),
        heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
        heapTotal: Math.round(mem.heapTotal / 1024 / 1024),
      },
      iotSummary: iotLagRes.rows[0] ?? { offline_count: 0, total_devices: 0 },
      latestBackup: backupRes.rows[0] ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      { status: 'error', message: err instanceof Error ? err.message : 'Health check failed' },
      { status: 500 }
    );
  }
}
