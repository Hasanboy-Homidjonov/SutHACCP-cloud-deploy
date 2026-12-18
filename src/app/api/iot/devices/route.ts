import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { sha256Hex } from '@/modules/auth/password';
import { writeAuditLog } from '@/modules/audit/service';
import { syncDeviceHealthAlerts } from '@/modules/iot/service';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'iot:read');
  if (!check.ok) return check.response;
  const { auth } = check;

  await syncDeviceHealthAlerts(auth.tenantId);

  const isLineScoped = auth.role === 'OPERATOR';
  const res = await dbQuery(
    `SELECT d.id, d.device_code, d.name, d.device_type, d.model, d.serial_number,
            d.metric, d.unit, d.location_name, d.integration_mode,
            d.heartbeat_timeout_sec, d.installed_at, d.last_calibrated_at,
            d.next_calibration_due_at, d.last_seen_at, d.last_value::float8, d.comm_status,
            cp.id AS control_point_id, cp.cp_code, cp.name AS cp_name,
            cp.critical_min::float8, cp.critical_max::float8,
            (d.next_calibration_due_at IS NOT NULL AND d.next_calibration_due_at < NOW()) AS calibration_overdue
     FROM iot_devices d
     LEFT JOIN control_points cp ON cp.id = d.control_point_id
     WHERE d.tenant_id = $1
       AND ($2::boolean = FALSE OR (COALESCE(array_length($3::uuid[], 1), 0) > 0 AND d.line_id = ANY($3::uuid[])))
     ORDER BY d.created_at ASC
     LIMIT 100`,
    [auth.tenantId, isLineScoped, auth.assignedLineIds]
  );

  return NextResponse.json({ devices: res.rows });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'iot:manage');
  if (!check.ok) return check.response;
  const { auth } = check;

  try {
    const body = (await req.json()) as {
      deviceCode?: string;
      name?: string;
      deviceType?: string;
      model?: string;
      serialNumber?: string;
      metric?: 'TEMPERATURE' | 'PH' | 'HUMIDITY' | 'PRESSURE' | 'FLOW' | 'LEVEL';
      unit?: string;
      locationName?: string;
      controlPointId?: string | null;
      integrationMode?: 'REAL' | 'DEMO_SIMULATOR';
      deviceToken?: string;
      nextCalibrationDueAt?: string | null;
    };

    if (!body.deviceCode?.trim() || !body.name?.trim() || !body.metric || !body.unit?.trim()) {
      return NextResponse.json(
        { error: 'Qurilma kodi, nomi, o‘lchov ko‘rsatkichi va birligi majburiy' },
        { status: 400 }
      );
    }

    const tokenPlain = body.deviceToken?.trim() || `dev-${Date.now().toString(36)}`;
    const r = await dbQuery<{ id: string }>(
      `INSERT INTO iot_devices (
         tenant_id, control_point_id, device_code, name, device_type, model, serial_number,
         metric, unit, location_name, integration_mode, device_token_hash,
         last_calibrated_at, next_calibration_due_at, comm_status
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7,
         $8, $9, $10, $11, $12,
         NOW(), $13::timestamptz, 'UNKNOWN'
       ) RETURNING id`,
      [
        auth.tenantId,
        body.controlPointId || null,
        body.deviceCode.trim().toUpperCase(),
        body.name.trim(),
        (body.deviceType || 'Sanoat sensori').trim(),
        (body.model || 'PT100/Gateway').trim(),
        (body.serialNumber || `SN-${Date.now()}`).trim(),
        body.metric,
        body.unit.trim(),
        (body.locationName || 'Asosiy sex').trim(),
        body.integrationMode || 'REAL',
        sha256Hex(tokenPlain),
        body.nextCalibrationDueAt || new Date(Date.now() + 180 * 86400_000).toISOString(),
      ]
    );

    await writeAuditLog({
      tenantId: auth.tenantId,
      actorUserId: auth.userId,
      actorName: auth.fullName,
      actorRole: auth.role,
      action: 'IOT_DEVICE_REGISTERED',
      entityType: 'iot_device',
      entityId: r.rows[0].id,
      newValue: { deviceCode: body.deviceCode, integrationMode: body.integrationMode || 'REAL' },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ ok: true, id: r.rows[0].id, deviceToken: tokenPlain }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Qurilma qo‘shishda xatolik' },
      { status: 400 }
    );
  }
}
