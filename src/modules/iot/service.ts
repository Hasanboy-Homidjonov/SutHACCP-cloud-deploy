import crypto from 'crypto';
import { dbQuery, withTransaction } from '@/db/client';
import { sha256Hex } from '@/modules/auth/password';
import { evaluateReadingAgainstLimits } from '@/modules/monitoring/evaluator';
import { writeAuditLog } from '@/modules/audit/service';
import { publishTenantLive } from './liveHub';
import { notifyTenantTelegramAlert } from '@/modules/onboarding/telegram';

export interface IngestReadingPayload {
  messageId: string;
  value: number;
  measuredAt: string;
  productionBatchId?: string | null;
}

export interface AuthenticatedDevice {
  id: string;
  tenant_id: string;
  device_code: string;
  name: string;
  metric: string;
  unit: string;
  control_point_id: string | null;
  integration_mode: string;
}

export async function authenticateDevice(
  deviceCode: string,
  rawToken: string
): Promise<AuthenticatedDevice | null> {
  if (!deviceCode || !rawToken) return null;
  const incomingHash = sha256Hex(rawToken);

  const res = await dbQuery<AuthenticatedDevice & { device_token_hash: string }>(
    `SELECT d.id, d.tenant_id, d.device_code, d.name, d.metric, d.unit,
            d.control_point_id, d.integration_mode, d.device_token_hash
     FROM iot_devices d
     JOIN tenants t ON t.id = d.tenant_id
     WHERE d.device_code = $1 AND t.status = 'ACTIVE'
     LIMIT 1`,
    [deviceCode]
  );

  const dev = res.rows[0];
  if (!dev) return null;

  const a = Buffer.from(incomingHash, 'hex');
  const b = Buffer.from(dev.device_token_hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  return dev;
}

export async function ingestDeviceReadings(
  device: AuthenticatedDevice,
  readings: IngestReadingPayload[]
): Promise<{ accepted: number; deduplicated: number; deviationsCreated: number }> {
  if (readings.length === 0) return { accepted: 0, deduplicated: 0, deviationsCreated: 0 };
  if (readings.length > 500) {
    throw new Error('Bir paketda maksimal 500 ta o‘lchov yuborish mumkin');
  }

  const result = await withTransaction(async (tx) => {
    let cpRow:
      | {
          id: string;
          cp_code: string;
          name: string;
          plan_version_id: string;
          critical_min: string | null;
          critical_max: string | null;
          warning_min: string | null;
          warning_max: string | null;
          unit: string;
        }
      | undefined;

    if (device.control_point_id) {
      const cpRes = await tx.query<NonNullable<typeof cpRow>>(
        `SELECT id, cp_code, name, plan_version_id, critical_min, critical_max, warning_min, warning_max, unit
         FROM control_points
         WHERE id = $1 AND tenant_id = $2
         LIMIT 1`,
        [device.control_point_id, device.tenant_id]
      );
      cpRow = cpRes.rows[0];
    }

    let accepted = 0;
    let deduplicated = 0;
    let deviationsCreated = 0;
    let latestMeasuredMs = 0;
    let latestVal = 0;
    const eventsToPublish: Array<Parameters<typeof publishTenantLive>[0]> = [];
    let latestAlert: { severity: 'WARNING' | 'CRITICAL'; title: string; body: string } | null = null;

    const prepared: Array<{
      item: IngestReadingPayload;
      measuredIso: string;
      measuredMs: number;
      receivedIso: string;
      isBufferedLate: boolean;
      status: 'NORMAL' | 'WARNING' | 'CRITICAL';
      limitText: string;
    }> = [];
    const seenBatchMsgIds = new Set<string>();
    const nowMs = Date.now();
    const receivedIso = new Date(nowMs).toISOString();

    for (const item of readings) {
      if (!item.messageId || !Number.isFinite(item.value) || !item.measuredAt) {
        continue;
      }
      if (seenBatchMsgIds.has(item.messageId)) {
        deduplicated += 1;
        continue;
      }
      const measuredDate = new Date(item.measuredAt);
      if (Number.isNaN(measuredDate.getTime())) continue;
      seenBatchMsgIds.add(item.messageId);

      const evaluated = evaluateReadingAgainstLimits(item.value, cpRow);
      const status: 'NORMAL' | 'WARNING' | 'CRITICAL' =
        evaluated.status === 'CRITICAL'
          ? 'CRITICAL'
          : evaluated.status === 'WARNING'
            ? 'WARNING'
            : 'NORMAL';
      prepared.push({
        item,
        measuredIso: measuredDate.toISOString(),
        measuredMs: measuredDate.getTime(),
        receivedIso,
        isBufferedLate: nowMs - measuredDate.getTime() > 60_000,
        status,
        limitText: evaluated.limitText,
      });
    }

    // Multi-row batch INSERT (reduces 500 queries down to 5 queries)
    const insertedMap = new Map<string, string>();
    for (let start = 0; start < prepared.length; start += 100) {
      const chunk = prepared.slice(start, start + 100);
      const valuesSql: string[] = [];
      const params: unknown[] = [];
      let pIdx = 1;
      for (const row of chunk) {
        valuesSql.push(
          `($${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++})`
        );
        params.push(
          device.tenant_id,
          device.id,
          device.control_point_id,
          cpRow?.plan_version_id ?? null,
          row.item.productionBatchId ?? null,
          row.item.messageId,
          device.metric,
          row.item.value,
          device.unit,
          row.status,
          row.measuredIso,
          row.receivedIso,
          row.isBufferedLate
        );
      }
      const batchRes = await tx.query<{ id: string; message_id: string }>(
        `INSERT INTO iot_readings (
           tenant_id, device_id, control_point_id, plan_version_id, production_batch_id,
           message_id, metric, value, unit, status, measured_at, received_at, is_buffered_late
         ) VALUES ${valuesSql.join(', ')}
         ON CONFLICT (tenant_id, device_id, message_id) DO NOTHING
         RETURNING id::text, message_id`,
        params
      );
      for (const r of batchRes.rows) {
        insertedMap.set(r.message_id, r.id);
      }
    }

    for (const row of prepared) {
      const readingId = insertedMap.get(row.item.messageId);
      if (!readingId) {
        deduplicated += 1;
        continue;
      }

      accepted += 1;
      const { item, measuredIso, measuredMs, status, limitText, isBufferedLate } = row;

      if (measuredMs >= latestMeasuredMs) {
        latestMeasuredMs = measuredMs;
        latestVal = item.value;
      }

      if (status === 'CRITICAL' || status === 'WARNING') {
        const title = cpRow
          ? `IoT ${device.device_code} (${cpRow.cp_code}): ${status === 'CRITICAL' ? 'Kritik og‘ish' : 'Ogohlantirish'}`
          : `IoT ${device.device_code}: limitdan chetlanish`;
        const desc = `Sensor qiymati ${item.value} ${device.unit} (chegara: ${limitText || 'belgilanmagan'}), o‘lchov vaqti: ${measuredIso}. Mahsulot holati vakolatli xodim tomonidan baholanadi.`;

        const devRes = await tx.query<{ id: string }>(
          `INSERT INTO deviations (
             tenant_id, control_point_id, iot_reading_id, device_id, production_batch_id,
             severity, source_type, title, description, metric, observed_value, limit_text,
             status, product_disposition, detected_at
           ) VALUES (
             $1, $2, $3::bigint, $4, $5,
             $6, 'IOT', $7, $8, $9, $10, $11,
             'OPEN', 'PENDING_REVIEW', $12
           ) RETURNING id::text`,
          [
            device.tenant_id,
            device.control_point_id,
            readingId,
            device.id,
            item.productionBatchId ?? null,
            status === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
            title,
            desc,
            device.metric,
            item.value,
            limitText,
            measuredIso,
          ]
        );
        deviationsCreated += 1;

        await tx.query(
          `INSERT INTO notifications (
             tenant_id, target_role, severity, title, body, entity_type, entity_id
           ) VALUES ($1, 'HACCP_MANAGER', $2, $3, $4, 'DEVIATION', $5)`,
          [
            device.tenant_id,
            status === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
            title,
            desc,
            devRes.rows[0].id,
          ]
        );
        latestAlert = {
          severity: status === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
          title,
          body: desc,
        };

        await writeAuditLog(
          {
            tenantId: device.tenant_id,
            actorUserId: null,
            actorName: `IoT:${device.device_code}`,
            actorRole: 'IOT_DEVICE',
            action: 'IOT_DEVIATION_DETECTED',
            entityType: 'deviation',
            entityId: devRes.rows[0].id,
            newValue: {
              deviceCode: device.device_code,
              value: item.value,
              unit: device.unit,
              status,
              measuredAt: measuredIso,
              receivedAt: row.receivedIso,
              isBufferedLate,
            },
          },
          tx
        );
      }

      eventsToPublish.push({
        tenantId: device.tenant_id,
        deviceId: device.id,
        deviceCode: device.device_code,
        metric: device.metric,
        value: item.value,
        unit: device.unit,
        status,
        measuredAt: measuredIso,
        receivedAt: row.receivedIso,
        isBufferedLate,
      });
    }

    if (accepted > 0) {
      await tx.query(
        `UPDATE iot_devices
         SET last_seen_at = GREATEST(COALESCE(last_seen_at, '1970-01-01'::timestamptz), $1::timestamptz),
             last_value = $2,
             comm_status = 'ONLINE'
         WHERE id = $3 AND tenant_id = $4`,
        [new Date(latestMeasuredMs || Date.now()).toISOString(), latestVal, device.id, device.tenant_id]
      );
    }

    return { accepted, deduplicated, deviationsCreated, eventsToPublish, latestAlert };
  });

  for (const ev of result.eventsToPublish) {
    publishTenantLive(ev);
  }
  if (result.latestAlert) {
    void notifyTenantTelegramAlert(device.tenant_id, result.latestAlert).catch(() => undefined);
  }

  return {
    accepted: result.accepted,
    deduplicated: result.deduplicated,
    deviationsCreated: result.deviationsCreated,
  };
}

const healthSyncTimestamps = new Map<string, number>();

/**
 * Evaluate offline sensors and overdue calibrations for a tenant without duplicating open alerts.
 * Throttled per tenant (every 20s) to keep GET /api/dashboard and GET /api/iot/devices fast.
 */
export async function syncDeviceHealthAlerts(tenantId: string): Promise<void> {
  const now = Date.now();
  const lastSync = healthSyncTimestamps.get(tenantId) || 0;
  if (now - lastSync < 20_000) return;
  if (healthSyncTimestamps.size > 500) {
    healthSyncTimestamps.clear();
  }
  healthSyncTimestamps.set(tenantId, now);

  // Mark devices offline if last_seen_at > heartbeat_timeout_sec ago
  const offlineRes = await dbQuery<{ id: string; device_code: string; name: string; last_seen_at: string | null }>(
    `UPDATE iot_devices
     SET comm_status = 'OFFLINE'
     WHERE tenant_id = $1
       AND comm_status = 'ONLINE'
       AND last_seen_at IS NOT NULL
       AND last_seen_at < NOW() - (heartbeat_timeout_sec || ' seconds')::interval
     RETURNING id, device_code, name, last_seen_at`,
    [tenantId]
  );

  for (const d of offlineRes.rows) {
    const existing = await dbQuery<{ id: string }>(
      `SELECT id FROM deviations
       WHERE tenant_id = $1 AND device_id = $2 AND source_type = 'OFFLINE' AND status != 'CLOSED'
       LIMIT 1`,
      [tenantId, d.id]
    );
    if (!existing.rows[0]) {
      const title = `Sensor aloqasi uzildi: ${d.device_code} (${d.name})`;
      const body = `Oxirgi ma’lumot vaqti: ${d.last_seen_at || 'noma’lum'}. Gateway yoki sensor aloqasini tekshiring.`;
      const dev = await dbQuery<{ id: string }>(
        `INSERT INTO deviations (
           tenant_id, device_id, severity, source_type, title, description, status, product_disposition
         ) VALUES ($1, $2, 'WARNING', 'OFFLINE', $3, $4, 'OPEN', 'PENDING_REVIEW')
         RETURNING id`,
        [tenantId, d.id, title, body]
      );
      await dbQuery(
        `INSERT INTO notifications (tenant_id, target_role, severity, title, body, entity_type, entity_id)
         VALUES ($1, 'COMPANY_ADMIN', 'WARNING', $2, $3, 'DEVIATION', $4)`,
        [tenantId, title, body, dev.rows[0].id]
      );
      void notifyTenantTelegramAlert(tenantId, {
        severity: 'WARNING',
        title,
        body,
      }).catch(() => undefined);
    }
  }
}

export interface ChartBucketPoint {
  bucketTime: string;
  avgVal: number;
  minVal: number;
  maxVal: number;
  sampleCount: number;
  criticalCount: number;
  warningCount: number;
}

/**
 * Fetch time-bucketed IoT readings capped at <= maxPoints while preserving min/max/critical spikes.
 */
export async function getDeviceTimeSeries(params: {
  tenantId: string;
  deviceId: string;
  fromIso: string;
  toIso: string;
  maxPoints?: number;
}): Promise<{
  buckets: ChartBucketPoint[];
  limits: {
    criticalMin: number | null;
    criticalMax: number | null;
    warningMin: number | null;
    warningMax: number | null;
    unit: string;
  } | null;
}> {
  const maxPoints = Math.min(Math.max(params.maxPoints ?? 160, 20), 300);
  const fromMs = new Date(params.fromIso).getTime();
  const toMs = new Date(params.toIso).getTime();
  const spanSec = Math.max(Math.floor((toMs - fromMs) / 1000), 60);
  const bucketSec = Math.max(Math.ceil(spanSec / maxPoints), 1);

  const devRes = await dbQuery<{
    unit: string;
    critical_min: string | null;
    critical_max: string | null;
    warning_min: string | null;
    warning_max: string | null;
  }>(
    `SELECT d.unit, cp.critical_min, cp.critical_max, cp.warning_min, cp.warning_max
     FROM iot_devices d
     LEFT JOIN control_points cp ON cp.id = d.control_point_id
     WHERE d.id = $1 AND d.tenant_id = $2
     LIMIT 1`,
    [params.deviceId, params.tenantId]
  );

  const dev = devRes.rows[0];
  if (!dev) {
    throw new Error('Qurilma topilmadi');
  }

  const sql = `
    SELECT
      to_timestamp(floor(extract(epoch FROM measured_at) / $5) * $5) AT TIME ZONE 'UTC' AS bucket_utc,
      AVG(value)::float8 AS avg_val,
      MIN(value)::float8 AS min_val,
      MAX(value)::float8 AS max_val,
      COUNT(*)::int AS sample_count,
      COUNT(*) FILTER (WHERE status = 'CRITICAL')::int AS critical_count,
      COUNT(*) FILTER (WHERE status = 'WARNING')::int AS warning_count
    FROM iot_readings
    WHERE tenant_id = $1
      AND device_id = $2
      AND measured_at >= $3::timestamptz
      AND measured_at <= $4::timestamptz
    GROUP BY 1
    ORDER BY 1 ASC
    LIMIT $6
  `;

  const res = await dbQuery<{
    bucket_utc: string;
    avg_val: number;
    min_val: number;
    max_val: number;
    sample_count: number;
    critical_count: number;
    warning_count: number;
  }>(sql, [params.tenantId, params.deviceId, params.fromIso, params.toIso, bucketSec, maxPoints + 5]);

  return {
    buckets: res.rows.map((r) => ({
      bucketTime: new Date(r.bucket_utc).toISOString(),
      avgVal: Number(r.avg_val.toFixed(2)),
      minVal: Number(r.min_val.toFixed(2)),
      maxVal: Number(r.max_val.toFixed(2)),
      sampleCount: r.sample_count,
      criticalCount: r.critical_count,
      warningCount: r.warning_count,
    })),
    limits: {
      criticalMin: dev.critical_min !== null ? Number(dev.critical_min) : null,
      criticalMax: dev.critical_max !== null ? Number(dev.critical_max) : null,
      warningMin: dev.warning_min !== null ? Number(dev.warning_min) : null,
      warningMax: dev.warning_max !== null ? Number(dev.warning_max) : null,
      unit: dev.unit,
    },
  };
}
