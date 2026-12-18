import { withTransaction, dbQuery } from '@/db/client';
import { writeAuditLog } from '@/modules/audit/service';
import { evaluateReadingAgainstLimits } from './evaluator';
import { notifyTenantTelegramAlert } from '@/modules/onboarding/telegram';

export interface CreateManualMonitoringInput {
  tenantId: string;
  actorUserId: string;
  actorName: string;
  actorRole: string;
  ipAddress?: string;
  siteId?: string | null;
  lineId?: string | null;
  productId?: string | null;
  productionBatchId?: string | null;
  controlPointId?: string | null;
  journalType: 'RECEIVING' | 'PASTEURIZATION' | 'COOLING' | 'FERMENTATION' | 'PACKAGING' | 'STORAGE' | 'SANITATION';
  metric: string;
  value: number;
  unit: string;
  measuredAt?: string;
  note?: string;
  clientRequestId?: string;
}

export interface MonitoringResult {
  recordId: string;
  resultStatus: string;
  deviationId: string | null;
  deduplicated: boolean;
}

export async function recordManualMonitoring(input: CreateManualMonitoringInput): Promise<MonitoringResult> {
  const alertToSend: Array<{ severity: 'WARNING' | 'CRITICAL'; title: string; body: string }> = [];
  const res = await withTransaction(async (tx) => {
    // 1. Idempotency check if clientRequestId is provided
    if (input.clientRequestId) {
      const existing = await tx.query<{ id: string; result_status: string }>(
        `SELECT id::text, result_status
         FROM monitoring_records
         WHERE tenant_id = $1 AND client_request_id = $2
         LIMIT 1`,
        [input.tenantId, input.clientRequestId]
      );
      if (existing.rows[0]) {
        return {
          recordId: existing.rows[0].id,
          resultStatus: existing.rows[0].result_status,
          deviationId: null,
          deduplicated: true,
        };
      }
    }

    // 2. Load control point + approved plan version if controlPointId provided (tenant-scoped!)
    let planVersionId: string | null = null;
    let cpRow:
      | {
          id: string;
          cp_code: string;
          name: string;
          plan_version_id: string;
          plan_status: string;
          critical_min: string | null;
          critical_max: string | null;
          warning_min: string | null;
          warning_max: string | null;
          unit: string;
        }
      | undefined;

    if (input.controlPointId) {
      const cpRes = await tx.query<NonNullable<typeof cpRow>>(
        `SELECT cp.id, cp.cp_code, cp.name, cp.plan_version_id, p.status AS plan_status,
                cp.critical_min, cp.critical_max, cp.warning_min, cp.warning_max, cp.unit
         FROM control_points cp
         JOIN haccp_plan_versions p ON p.id = cp.plan_version_id
         WHERE cp.id = $1 AND cp.tenant_id = $2
         LIMIT 1`,
        [input.controlPointId, input.tenantId]
      );
      cpRow = cpRes.rows[0];
      if (!cpRow) {
        throw new Error('Tanlangan nazorat nuqtasi (CCP/OPRP) ushbu korxonada topilmadi');
      }
      planVersionId = cpRow.plan_version_id;
    }

    const { status, limitText } = evaluateReadingAgainstLimits(input.value, cpRow);
    const measuredAt = input.measuredAt ? new Date(input.measuredAt).toISOString() : new Date().toISOString();

    // 3. Insert monitoring record
    const recRes = await tx.query<{ id: string }>(
      `INSERT INTO monitoring_records (
         tenant_id, site_id, line_id, product_id, production_batch_id,
         control_point_id, plan_version_id, source_type, client_request_id,
         journal_type, metric, value, unit, result_status, measured_at,
         recorded_by, note
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, 'MANUAL', $8,
         $9, $10, $11, $12, $13, $14,
         $15, $16
       )
       RETURNING id::text`,
      [
        input.tenantId,
        input.siteId || null,
        input.lineId || null,
        input.productId || null,
        input.productionBatchId || null,
        input.controlPointId || null,
        planVersionId,
        input.clientRequestId || null,
        input.journalType,
        input.metric,
        input.value,
        input.unit,
        status,
        measuredAt,
        input.actorUserId,
        input.note || '',
      ]
    );
    const recordId = recRes.rows[0].id;

    // 4. Create deviation + notification if WARNING or CRITICAL
    let deviationId: string | null = null;
    if (status === 'CRITICAL' || status === 'WARNING') {
      const title = cpRow
        ? `${cpRow.cp_code} (${cpRow.name}): ${status === 'CRITICAL' ? 'Kritik limitdan og‘ish' : 'Ogohlantirish chegarasi'}`
        : `${input.metric}: limitdan chetlanish`;
      const desc = `Qo‘lda monitoring qiymati ${input.value} ${input.unit} (chegara: ${limitText || 'belgilanmagan'}). Mahsulot holati vakolatli xodim qarori bilan baholanadi.`;

      const devRes = await tx.query<{ id: string }>(
        `INSERT INTO deviations (
           tenant_id, control_point_id, monitoring_record_id, production_batch_id,
           severity, source_type, title, description, metric, observed_value, limit_text,
           status, product_disposition, detected_at
         ) VALUES (
           $1, $2, $3::bigint, $4,
           $5, 'MANUAL', $6, $7, $8, $9, $10,
           'OPEN', 'PENDING_REVIEW', $11
         ) RETURNING id::text`,
        [
          input.tenantId,
          input.controlPointId || null,
          recordId,
          input.productionBatchId || null,
          status === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
          title,
          desc,
          input.metric,
          input.value,
          limitText,
          measuredAt,
        ]
      );
      deviationId = devRes.rows[0].id;

      await tx.query(
        `INSERT INTO notifications (
           tenant_id, target_role, severity, title, body, entity_type, entity_id
         ) VALUES ($1, 'HACCP_MANAGER', $2, $3, $4, 'DEVIATION', $5)`,
        [
          input.tenantId,
          status === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
          title,
          desc,
          deviationId,
        ]
      );
      alertToSend.push({
        severity: status === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
        title,
        body: desc,
      });
    }

    // 5. Audit trail in same ACID transaction
    await writeAuditLog(
      {
        tenantId: input.tenantId,
        actorUserId: input.actorUserId,
        actorName: input.actorName,
        actorRole: input.actorRole,
        action: 'MONITORING_CREATED',
        entityType: 'monitoring_record',
        entityId: recordId,
        newValue: {
          controlPointId: input.controlPointId || null,
          planVersionId,
          metric: input.metric,
          value: input.value,
          unit: input.unit,
          resultStatus: status,
          deviationId,
        },
        ipAddress: input.ipAddress,
      },
      tx
    );

    return { recordId, resultStatus: status, deviationId, deduplicated: false };
  });

  if (alertToSend[0]) {
    void notifyTenantTelegramAlert(input.tenantId, alertToSend[0]).catch(() => undefined);
  }
  return res;
}

/**
 * Amend a monitoring record without deleting history (TZ 13.2 & AT-07).
 */
export async function amendMonitoringRecord(params: {
  tenantId: string;
  originalRecordId: string;
  newValue: number;
  reason: string;
  actorUserId: string;
  actorName: string;
  actorRole: string;
  ipAddress?: string;
}): Promise<{ amendedRecordId: string; resultStatus: string }> {
  if (!params.reason.trim()) {
    throw new Error('Tuzatish sababi kiritilishi shart');
  }

  return withTransaction(async (tx) => {
    const origRes = await tx.query<{
      id: string;
      site_id: string | null;
      line_id: string | null;
      product_id: string | null;
      production_batch_id: string | null;
      control_point_id: string | null;
      plan_version_id: string | null;
      source_type: string;
      journal_type: string;
      metric: string;
      value: string;
      unit: string;
      result_status: string;
      measured_at: string;
      note: string;
      is_superseded: boolean;
    }>(
      `SELECT id::text, site_id, line_id, product_id, production_batch_id,
              control_point_id, plan_version_id, source_type, journal_type,
              metric, value::text, unit, result_status, measured_at, note, is_superseded
       FROM monitoring_records
       WHERE id = $1::bigint AND tenant_id = $2
       FOR UPDATE`,
      [params.originalRecordId, params.tenantId]
    );

    const orig = origRes.rows[0];
    if (!orig) throw new Error('Monitoring yozuvi topilmadi');
    if (orig.is_superseded) throw new Error('Ushbu yozuv allaqachon yangilangan versiya bilan almashtirilgan');

    let cpLimits = null;
    if (orig.control_point_id) {
      const cpRes = await tx.query<{
        critical_min: string | null;
        critical_max: string | null;
        warning_min: string | null;
        warning_max: string | null;
        unit: string;
      }>(
        `SELECT critical_min, critical_max, warning_min, warning_max, unit
         FROM control_points WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [orig.control_point_id, params.tenantId]
      );
      cpLimits = cpRes.rows[0] ?? null;
    }

    const { status } = evaluateReadingAgainstLimits(params.newValue, cpLimits);

    await tx.query(
      `UPDATE monitoring_records SET is_superseded = TRUE WHERE id = $1::bigint AND tenant_id = $2`,
      [params.originalRecordId, params.tenantId]
    );

    const insRes = await tx.query<{ id: string }>(
      `INSERT INTO monitoring_records (
         tenant_id, site_id, line_id, product_id, production_batch_id,
         control_point_id, plan_version_id, source_type, journal_type,
         metric, value, unit, result_status, measured_at, recorded_by,
         note, amended_from_id, amendment_reason
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8, $9,
         $10, $11, $12, $13, $14, $15,
         $16, $17::bigint, $18
       ) RETURNING id::text`,
      [
        params.tenantId,
        orig.site_id,
        orig.line_id,
        orig.product_id,
        orig.production_batch_id,
        orig.control_point_id,
        orig.plan_version_id,
        orig.source_type,
        orig.journal_type,
        orig.metric,
        params.newValue,
        orig.unit,
        status,
        orig.measured_at,
        params.actorUserId,
        orig.note,
        params.originalRecordId,
        params.reason.trim(),
      ]
    );

    const amendedRecordId = insRes.rows[0].id;

    await writeAuditLog(
      {
        tenantId: params.tenantId,
        actorUserId: params.actorUserId,
        actorName: params.actorName,
        actorRole: params.actorRole,
        action: 'MONITORING_AMENDED',
        entityType: 'monitoring_record',
        entityId: amendedRecordId,
        previousValue: {
          id: orig.id,
          value: Number(orig.value),
          resultStatus: orig.result_status,
        },
        newValue: {
          id: amendedRecordId,
          value: params.newValue,
          resultStatus: status,
          amendedFromId: orig.id,
        },
        reason: params.reason.trim(),
        ipAddress: params.ipAddress,
      },
      tx
    );

    return { amendedRecordId, resultStatus: status };
  });
}

export async function listMonitoringRecordsCursor(params: {
  tenantId: string;
  journalType?: string;
  status?: string;
  cursorTime?: string;
  cursorId?: string;
  limit?: number;
  restrictToLineIds?: string[];
  restrictToUserId?: string;
}) {
  const limit = Math.min(Math.max(params.limit ?? 30, 1), 100);
  const conditions: string[] = ['m.tenant_id = $1'];
  const values: unknown[] = [params.tenantId];
  let idx = 2;

  if (params.restrictToLineIds && params.restrictToLineIds.length > 0) {
    conditions.push(`(m.line_id = ANY($${idx++}::uuid[]) OR m.recorded_by = $${idx++}::uuid)`);
    values.push(params.restrictToLineIds, params.restrictToUserId || '00000000-0000-0000-0000-000000000000');
  } else if (params.restrictToUserId) {
    conditions.push(`m.recorded_by = $${idx++}::uuid`);
    values.push(params.restrictToUserId);
  }
  if (params.journalType) {
    conditions.push(`m.journal_type = $${idx++}`);
    values.push(params.journalType);
  }
  if (params.status) {
    conditions.push(`m.result_status = $${idx++}`);
    values.push(params.status);
  }
  if (params.cursorTime && params.cursorId) {
    conditions.push(`(m.measured_at, m.id) < ($${idx++}::timestamptz, $${idx++}::bigint)`);
    values.push(params.cursorTime, params.cursorId);
  }

  values.push(limit + 1);
  const sql = `
    SELECT
      m.id::text,
      m.journal_type,
      m.source_type,
      m.metric,
      m.value::float8 AS value,
      m.unit,
      m.result_status,
      m.measured_at,
      m.received_at,
      m.note,
      m.amended_from_id::text,
      m.amendment_reason,
      m.is_superseded,
      p.name AS product_name,
      b.batch_code,
      cp.cp_code,
      cp.name AS cp_name,
      u.full_name AS recorded_by_name,
      d.device_code
    FROM monitoring_records m
    LEFT JOIN products p ON p.id = m.product_id
    LEFT JOIN production_batches b ON b.id = m.production_batch_id
    LEFT JOIN control_points cp ON cp.id = m.control_point_id
    LEFT JOIN users u ON u.id = m.recorded_by
    LEFT JOIN iot_devices d ON d.id = m.device_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY m.measured_at DESC, m.id DESC
    LIMIT $${idx}
  `;

  const res = await dbQuery(sql, values);
  const hasMore = res.rows.length > limit;
  const items = hasMore ? res.rows.slice(0, limit) : res.rows;
  const last = items[items.length - 1] as { measured_at?: string; id?: string } | undefined;

  return {
    items,
    nextCursor: hasMore && last ? { cursorTime: last.measured_at, cursorId: last.id } : null,
  };
}
