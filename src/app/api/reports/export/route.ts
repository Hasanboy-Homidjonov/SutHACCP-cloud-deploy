import { dbQuery } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

function csvEscape(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'reports:export');
  if (!check.ok) return check.response;
  const { auth } = check;

  const url = new URL(req.url);
  const reportType = url.searchParams.get('type') || 'monitoring';
  const days = Math.min(Math.max(Number(url.searchParams.get('days') || 30), 1), 365);
  const journalType = url.searchParams.get('journalType') || null;
  const fromIso = new Date(Date.now() - days * 86400_000).toISOString();

  await writeAuditLog({
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.fullName,
    actorRole: auth.role,
    action: 'REPORT_EXPORTED',
    entityType: 'report',
    entityId: reportType,
    newValue: { reportType, days, journalType },
    ipAddress: getClientIp(req),
  });

  const encoder = new TextEncoder();
  const CHUNK_SIZE = 200;

  // Stream rows in small cursor batches so historical datasets never load into RAM at once.
  const stream = new ReadableStream({
    async start(controller) {
      try {
        // UTF-8 BOM for clean Uzbek characters in Excel
        controller.enqueue(encoder.encode('\uFEFF'));

        if (reportType === 'iot') {
          controller.enqueue(
            encoder.encode(
              'ID,Qurilma kodi,Ko‘rsatkich,Qiymat,Birlik,Holat,O‘lchov vaqti (UTC),Qabul vaqti (UTC),Kechikkan bufer\n'
            )
          );
          let cursorTime: string | null = null;
          let cursorId: string | null = null;
          while (true) {
            const params: unknown[] = [auth.tenantId, fromIso];
            let cursorSql = '';
            let idx = 3;
            if (cursorTime && cursorId) {
              cursorSql = `AND (r.measured_at, r.id) < ($${idx++}::timestamptz, $${idx++}::bigint)`;
              params.push(cursorTime, cursorId);
            }
            params.push(CHUNK_SIZE);

            const batch = await dbQuery<{
              id: string;
              device_code: string;
              metric: string;
              value: string;
              unit: string;
              status: string;
              measured_at: string;
              received_at: string;
              is_buffered_late: boolean;
            }>(
              `SELECT r.id::text, d.device_code, r.metric, r.value::text, r.unit, r.status,
                      r.measured_at::text, r.received_at::text, r.is_buffered_late
               FROM iot_readings r
               JOIN iot_devices d ON d.id = r.device_id
               WHERE r.tenant_id = $1 AND r.measured_at >= $2::timestamptz ${cursorSql}
               ORDER BY r.measured_at DESC, r.id DESC
               LIMIT $${idx}`,
              params
            );

            if (batch.rows.length === 0) break;
            let lines = '';
            for (const row of batch.rows) {
              lines +=
                [
                  row.id,
                  row.device_code,
                  row.metric,
                  row.value,
                  row.unit,
                  row.status,
                  row.measured_at,
                  row.received_at,
                  row.is_buffered_late ? 'Ha' : 'Yo‘q',
                ]
                  .map(csvEscape)
                  .join(',') + '\n';
            }
            controller.enqueue(encoder.encode(lines));

            if (batch.rows.length < CHUNK_SIZE) break;
            const last = batch.rows[batch.rows.length - 1];
            cursorTime = last.measured_at;
            cursorId = last.id;
          }
        } else if (reportType === 'audit') {
          controller.enqueue(
            encoder.encode('ID,Vaqt (UTC),Xodim,Rol,Amal,Obyekt turi,Obyekt ID,Sabab\n')
          );
          let cursorId: string | null = null;
          while (true) {
            const params: unknown[] = [auth.tenantId, fromIso];
            let cursorSql = '';
            let idx = 3;
            if (cursorId) {
              cursorSql = `AND a.id < $${idx++}::bigint`;
              params.push(cursorId);
            }
            params.push(CHUNK_SIZE);
            const batch = await dbQuery<{
              id: string;
              created_at: string;
              actor_name: string;
              actor_role: string;
              action: string;
              entity_type: string;
              entity_id: string;
              reason: string;
            }>(
              `SELECT a.id::text, a.created_at::text, a.actor_name, a.actor_role, a.action,
                      a.entity_type, a.entity_id, a.reason
               FROM audit_logs a
               WHERE a.tenant_id = $1 AND a.created_at >= $2::timestamptz ${cursorSql}
               ORDER BY a.id DESC
               LIMIT $${idx}`,
              params
            );
            if (batch.rows.length === 0) break;
            let lines = '';
            for (const row of batch.rows) {
              lines +=
                [
                  row.id,
                  row.created_at,
                  row.actor_name,
                  row.actor_role,
                  row.action,
                  row.entity_type,
                  row.entity_id,
                  row.reason,
                ]
                  .map(csvEscape)
                  .join(',') + '\n';
            }
            controller.enqueue(encoder.encode(lines));
            if (batch.rows.length < CHUNK_SIZE) break;
            cursorId = batch.rows[batch.rows.length - 1].id;
          }
        } else {
          controller.enqueue(
            encoder.encode(
              'ID,Jurnal,Manba,CCP/OPRP,Ko‘rsatkich,Qiymat,Birlik,Holat,O‘lchov vaqti (UTC),Partiya,Mas’ul,Izoh,Eskirganmi\n'
            )
          );
          let cursorTime: string | null = null;
          let cursorId: string | null = null;
          while (true) {
            const params: unknown[] = [auth.tenantId, fromIso, journalType];
            let cursorSql = '';
            let idx = 4;
            if (cursorTime && cursorId) {
              cursorSql = `AND (m.measured_at, m.id) < ($${idx++}::timestamptz, $${idx++}::bigint)`;
              params.push(cursorTime, cursorId);
            }
            params.push(CHUNK_SIZE);

            const batch = await dbQuery<{
              id: string;
              journal_type: string;
              source_type: string;
              cp_code: string | null;
              metric: string;
              value: string | null;
              unit: string;
              result_status: string;
              measured_at: string;
              batch_code: string | null;
              recorded_by_name: string | null;
              note: string;
              is_superseded: boolean;
            }>(
              `SELECT m.id::text, m.journal_type, m.source_type, cp.cp_code, m.metric, m.value::text,
                      m.unit, m.result_status, m.measured_at::text, b.batch_code,
                      u.full_name AS recorded_by_name, m.note, m.is_superseded
               FROM monitoring_records m
               LEFT JOIN control_points cp ON cp.id = m.control_point_id
               LEFT JOIN production_batches b ON b.id = m.production_batch_id
               LEFT JOIN users u ON u.id = m.recorded_by
               WHERE m.tenant_id = $1
                 AND m.measured_at >= $2::timestamptz
                 AND ($3::text IS NULL OR m.journal_type = $3)
                 ${cursorSql}
               ORDER BY m.measured_at DESC, m.id DESC
               LIMIT $${idx}`,
              params
            );

            if (batch.rows.length === 0) break;
            let lines = '';
            for (const row of batch.rows) {
              lines +=
                [
                  row.id,
                  row.journal_type,
                  row.source_type,
                  row.cp_code || '',
                  row.metric,
                  row.value ?? '',
                  row.unit,
                  row.result_status,
                  row.measured_at,
                  row.batch_code || '',
                  row.recorded_by_name || '',
                  row.note,
                  row.is_superseded ? 'Tuzatilgan (eski)' : 'Faol',
                ]
                  .map(csvEscape)
                  .join(',') + '\n';
            }
            controller.enqueue(encoder.encode(lines));

            if (batch.rows.length < CHUNK_SIZE) break;
            const last = batch.rows[batch.rows.length - 1];
            cursorTime = last.measured_at;
            cursorId = last.id;
          }
        }
        controller.close();
      } catch (err) {
        controller.error(err);
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="haccp-${reportType}-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
