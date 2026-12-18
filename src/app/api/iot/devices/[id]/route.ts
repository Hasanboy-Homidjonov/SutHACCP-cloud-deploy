import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const check = await requireApiAuth(req, 'iot:manage');
  if (!check.ok) return check.response;
  const { auth } = check;
  const { id } = await context.params;

  const body = (await req.json()) as {
    lastCalibratedAt?: string;
    nextCalibrationDueAt?: string;
    integrationMode?: 'REAL' | 'DEMO_SIMULATOR';
    controlPointId?: string | null;
  };

  const prev = await dbQuery(`SELECT id FROM iot_devices WHERE id = $1 AND tenant_id = $2`, [id, auth.tenantId]);
  if (!prev.rows[0]) {
    return NextResponse.json({ error: 'Qurilma topilmadi' }, { status: 404 });
  }

  await dbQuery(
    `UPDATE iot_devices
     SET last_calibrated_at = COALESCE($1::timestamptz, last_calibrated_at),
         next_calibration_due_at = COALESCE($2::timestamptz, next_calibration_due_at),
         integration_mode = COALESCE($3, integration_mode),
         control_point_id = COALESCE($4::uuid, control_point_id)
     WHERE id = $5 AND tenant_id = $6`,
    [
      body.lastCalibratedAt || null,
      body.nextCalibrationDueAt || null,
      body.integrationMode || null,
      body.controlPointId ?? null,
      id,
      auth.tenantId,
    ]
  );

  await writeAuditLog({
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.fullName,
    actorRole: auth.role,
    action: 'IOT_DEVICE_CALIBRATION_UPDATED',
    entityType: 'iot_device',
    entityId: id,
    newValue: body,
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true });
}
