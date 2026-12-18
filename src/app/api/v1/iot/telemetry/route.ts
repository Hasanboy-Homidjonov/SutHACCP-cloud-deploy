import { NextResponse } from 'next/server';
import { dbQuery } from '@/db/client';
import { requireApiAuth } from '@/modules/auth/session';
import { hasPermission } from '@/modules/auth/rbac';
import {
  authenticateDevice,
  ingestDeviceReadings,
  type AuthenticatedDevice,
  type IngestReadingPayload,
} from '@/modules/iot/service';

/**
 * Standard v1 IoT telemetry ingestion endpoint.
 * Supports:
 * 1) Gateway auth via x-device-code / x-device-token (or body deviceToken)
 * 2) Authenticated plant UI simulator session scoped strictly to auth.tenantId
 * Enforces duplicate protection via (device_id, message_id) idempotency.
 */
export async function POST(req: Request) {
  try {
    const headerCode = req.headers.get('x-device-code') || '';
    const headerToken = req.headers.get('x-device-token') || '';
    const body = (await req.json()) as {
      device_id?: string;
      deviceId?: string;
      deviceCode?: string;
      device_code?: string;
      deviceToken?: string;
      message_id?: string;
      messageId?: string;
      timestamp?: string;
      measuredAt?: string;
      measured_at?: string;
      value?: number;
      productionBatchId?: string | null;
      readings?: IngestReadingPayload[];
    };

    const code = (headerCode || body.deviceCode || body.device_code || '').trim().toUpperCase();
    const token = (headerToken || body.deviceToken || '').trim();
    const deviceUuid = (body.device_id || body.deviceId || '').trim();

    let device: AuthenticatedDevice | null = null;

    if (token && code) {
      device = await authenticateDevice(code, token);
      if (!device) {
        return NextResponse.json(
          { error: 'Qurilma identifikatsiyasi yoki tokeni noto‘g‘ri' },
          { status: 401 }
        );
      }
    } else {
      const authRes = await requireApiAuth(req);
      if (!authRes.ok) return authRes.response;
      const { auth } = authRes;

      if (!hasPermission(auth.role, 'iot:manage') && !hasPermission(auth.role, 'iot:read')) {
        return NextResponse.json({ error: 'Ruxsat yo‘q' }, { status: 403 });
      }
      if (!hasPermission(auth.role, 'iot:manage')) {
        return NextResponse.json(
          { error: 'Simulyator/telemetriya yuborish uchun iot:manage ruxsati talab etiladi' },
          { status: 403 }
        );
      }

      if (!deviceUuid && !code) {
        return NextResponse.json({ error: 'device_id yoki device_code majburiy' }, { status: 400 });
      }

      const devRes = await dbQuery<AuthenticatedDevice>(
        `SELECT d.id, d.tenant_id, d.device_code, d.name, d.metric, d.unit,
                d.control_point_id, d.integration_mode
         FROM iot_devices d
         JOIN tenants t ON t.id = d.tenant_id
         WHERE d.tenant_id = $1 AND t.status = 'ACTIVE'
           AND ($2::uuid IS NULL OR d.id = $2::uuid)
           AND ($3::text = '' OR d.device_code = $3)
         LIMIT 1`,
        [auth.tenantId, deviceUuid || null, code]
      );
      device = devRes.rows[0] ?? null;
      if (!device) {
        return NextResponse.json({ error: 'Qurilma topilmadi' }, { status: 404 });
      }
    }

    const msgId = body.message_id || body.messageId;
    const ts = body.timestamp || body.measuredAt || body.measured_at || new Date().toISOString();

    const batch: IngestReadingPayload[] = Array.isArray(body.readings)
      ? body.readings.map((r) => ({
          messageId: (r as unknown as { message_id?: string }).message_id || r.messageId,
          value: Number(r.value),
          measuredAt:
            (r as unknown as { timestamp?: string }).timestamp ||
            r.measuredAt ||
            new Date().toISOString(),
          productionBatchId: r.productionBatchId ?? null,
        }))
      : msgId && body.value !== undefined
        ? [
            {
              messageId: msgId,
              value: Number(body.value),
              measuredAt: ts,
              productionBatchId: body.productionBatchId ?? null,
            },
          ]
        : [];

    if (batch.length === 0) {
      return NextResponse.json({ error: 'Hech qanday yaroqli o‘lchov berilmadi' }, { status: 400 });
    }

    const result = await ingestDeviceReadings(device, batch);
    return NextResponse.json(
      { ok: true, deviceCode: device.device_code, deviceId: device.id, ...result },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Telemetry ingest xatosi' },
      { status: 400 }
    );
  }
}
