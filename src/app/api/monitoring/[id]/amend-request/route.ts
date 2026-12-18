import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const check = await requireApiAuth(req, 'monitoring.amend_request');
  if (!check.ok) return check.response;
  const { auth } = check;
  const { id } = await context.params;

  const body = (await req.json()) as { requestedValue?: number; reason?: string };
  if (!body.reason?.trim()) {
    return NextResponse.json({ error: 'Tuzatish so‘rovi sababi majburiy' }, { status: 400 });
  }

  const recRes = await dbQuery<{ id: string; recorded_by: string | null; value: string; unit: string }>(
    `SELECT id::text, recorded_by, value::text, unit
     FROM monitoring_records
     WHERE id = $1::bigint AND tenant_id = $2
     LIMIT 1`,
    [id, auth.tenantId]
  );
  const rec = recRes.rows[0];
  if (!rec) {
    return NextResponse.json({ error: 'Monitoring yozuvi topilmadi' }, { status: 404 });
  }
  if (auth.role === 'OPERATOR' && rec.recorded_by !== auth.userId) {
    return NextResponse.json({ error: 'Faqat o‘z yozuvlaringiz uchun tuzatish so‘rashingiz mumkin' }, { status: 403 });
  }

  await dbQuery(
    `INSERT INTO notifications (tenant_id, target_role, severity, title, body, entity_type, entity_id)
     VALUES ($1, 'HACCP_MANAGER', 'WARNING', $2, $3, 'monitoring_record', $4)`,
    [
      auth.tenantId,
      `Tuzatish so‘rovi (#${rec.id})`,
      `${auth.fullName}: ${rec.value} ${rec.unit} → ${body.requestedValue ?? '—'} (${body.reason.trim()})`,
      rec.id,
    ]
  );

  await writeAuditLog({
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.fullName,
    actorRole: auth.role,
    action: 'MONITORING_AMEND_REQUESTED',
    entityType: 'monitoring_record',
    entityId: rec.id,
    previousValue: { value: rec.value, unit: rec.unit },
    newValue: { requestedValue: body.requestedValue ?? null },
    reason: body.reason.trim(),
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true }, { status: 201 });
}
