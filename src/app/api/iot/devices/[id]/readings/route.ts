import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth } from '@/modules/auth/session';

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const check = await requireApiAuth(req, 'iot:read');
  if (!check.ok) return check.response;
  const { auth } = check;
  const { id } = await context.params;

  if (auth.role === 'OPERATOR') {
    const devCheck = await dbQuery<{ line_id: string | null }>(
      `SELECT line_id FROM iot_devices WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [id, auth.tenantId]
    );
    if (!devCheck.rows[0] || !devCheck.rows[0].line_id || !auth.assignedLineIds.includes(devCheck.rows[0].line_id)) {
      return NextResponse.json({ error: 'Ushbu liniya sensori sizga biriktirilmagan' }, { status: 403 });
    }
  }

  const url = new URL(req.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 40), 1), 200);
  const cursorTime = url.searchParams.get('cursorTime');
  const cursorId = url.searchParams.get('cursorId');

  const params: unknown[] = [auth.tenantId, id];
  let cursorClause = '';
  let idx = 3;
  if (cursorTime && cursorId) {
    cursorClause = `AND (r.measured_at, r.id) < ($${idx++}::timestamptz, $${idx++}::bigint)`;
    params.push(cursorTime, cursorId);
  }
  params.push(limit + 1);

  const res = await dbQuery<{
    id: string;
    message_id: string;
    metric: string;
    value: number;
    unit: string;
    status: string;
    measured_at: string;
    received_at: string;
    is_buffered_late: boolean;
  }>(
    `SELECT r.id::text, r.message_id, r.metric, r.value::float8, r.unit, r.status,
            r.measured_at, r.received_at, r.is_buffered_late
     FROM iot_readings r
     WHERE r.tenant_id = $1 AND r.device_id = $2 ${cursorClause}
     ORDER BY r.measured_at DESC, r.id DESC
     LIMIT $${idx}`,
    params
  );

  const hasMore = res.rows.length > limit;
  const items = hasMore ? res.rows.slice(0, limit) : res.rows;
  const last = items[items.length - 1];

  return NextResponse.json({
    items,
    nextCursor: hasMore && last ? { cursorTime: last.measured_at, cursorId: last.id } : null,
  });
}
