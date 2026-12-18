import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth } from '@/modules/auth/session';
import { getDeviceTimeSeries } from '@/modules/iot/service';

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
  const hours = Math.min(Math.max(Number(url.searchParams.get('hours') || 6), 1), 720);
  const rawTo = url.searchParams.get('to');
  const toDate = rawTo ? new Date(rawTo) : new Date();
  if (Number.isNaN(toDate.getTime())) {
    return NextResponse.json({ error: 'Noto‘g‘ri tugash sanasi' }, { status: 400 });
  }
  const rawFrom = url.searchParams.get('from');
  const fromDate = rawFrom ? new Date(rawFrom) : new Date(toDate.getTime() - hours * 3600_000);
  if (Number.isNaN(fromDate.getTime()) || fromDate.getTime() >= toDate.getTime()) {
    return NextResponse.json({ error: 'Noto‘g‘ri vaqt oralig‘i' }, { status: 400 });
  }
  const maxSpanMs = 90 * 86400_000;
  const clampedFrom =
    toDate.getTime() - fromDate.getTime() > maxSpanMs
      ? new Date(toDate.getTime() - maxSpanMs)
      : fromDate;
  const toIso = toDate.toISOString();
  const fromIso = clampedFrom.toISOString();
  const maxPoints = Number(url.searchParams.get('maxPoints') || 160);

  try {
    const data = await getDeviceTimeSeries({
      tenantId: auth.tenantId,
      deviceId: id,
      fromIso,
      toIso,
      maxPoints,
    });
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Grafik ma’lumotlarini olishda xatolik' },
      { status: 404 }
    );
  }
}
