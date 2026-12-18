import { NextResponse } from 'next/server';
import { dbQuery, withTransaction } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, ['deviations.view', 'deviations.report']);
  if (!check.ok) return check.response;
  const { auth } = check;

  const url = new URL(req.url);
  const status = url.searchParams.get('status') || null;

  const isOp = auth.role === 'OPERATOR';
  const opLines = auth.assignedLineIds;
  const devs = await dbQuery(
    `SELECT d.id, d.severity, d.source_type, d.title, d.description, d.metric,
            d.observed_value::float8, d.limit_text, d.status, d.product_disposition,
            d.detected_at, d.closed_at,
            cp.cp_code, cp.name AS cp_name,
            b.batch_code,
            dev.device_code,
            u.full_name AS closed_by_name
     FROM deviations d
     LEFT JOIN control_points cp ON cp.id = d.control_point_id
     LEFT JOIN production_batches b ON b.id = d.production_batch_id
     LEFT JOIN iot_devices dev ON dev.id = d.device_id
     LEFT JOIN monitoring_records mr ON mr.id = d.monitoring_record_id
     LEFT JOIN users u ON u.id = d.closed_by
     WHERE d.tenant_id = $1
       AND ($2::text IS NULL OR d.status = $2)
       AND (
         $3::boolean = FALSE
         OR mr.recorded_by = $5::uuid
         OR (
           COALESCE(array_length($4::uuid[], 1), 0) > 0
           AND (dev.line_id = ANY($4::uuid[]) OR mr.line_id = ANY($4::uuid[]))
         )
       )
     ORDER BY d.detected_at DESC
     LIMIT 100`,
    [auth.tenantId, status, isOp, opLines, auth.userId]
  );

  // Operators only report deviations on their own post; never expose company-wide CAPA records
  const actions = isOp
    ? { rows: [] }
    : await dbQuery(
        `SELECT ca.id, ca.deviation_id, ca.root_cause, ca.product_impact, ca.immediate_action,
                ca.preventive_action, ca.completed_at, ca.verified_at, ca.verification_note,
                u1.full_name AS responsible_name, u2.full_name AS verified_by_name
         FROM corrective_actions ca
         LEFT JOIN users u1 ON u1.id = ca.responsible_user_id
         LEFT JOIN users u2 ON u2.id = ca.verified_by
         WHERE ca.tenant_id = $1
         ORDER BY ca.created_at DESC
         LIMIT 100`,
        [auth.tenantId]
      );

  return NextResponse.json({
    deviations: devs.rows,
    correctiveActions: actions.rows,
  });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'deviations.report');
  if (!check.ok) return check.response;
  const { auth } = check;

  try {
    const body = (await req.json()) as {
      title?: string;
      description?: string;
      metric?: string;
      severity?: 'WARNING' | 'CRITICAL';
      productionBatchId?: string | null;
    };

    if (!body.title?.trim() || !body.description?.trim()) {
      return NextResponse.json({ error: 'Muammo sarlavhasi va tavsifi majburiy' }, { status: 400 });
    }

    const deviationId = await withTransaction(async (tx) => {
      const res = await tx.query<{ id: string }>(
        `INSERT INTO deviations (
           tenant_id, source_type, severity, title, description, metric,
           limit_text, production_batch_id, status, product_disposition
         ) VALUES ($1, 'MANUAL', $2, $3, $4, $5, 'Operator xabarnomasi', $6, 'OPEN', 'HOLD')
         RETURNING id`,
        [
          auth.tenantId,
          body.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
          body.title!.trim(),
          body.description!.trim(),
          body.metric || 'EQUIPMENT',
          body.productionBatchId || null,
        ]
      );
      const id = res.rows[0].id;

      await tx.query(
        `INSERT INTO notifications (tenant_id, target_role, severity, title, body, entity_type, entity_id)
         VALUES
           ($1, 'HACCP_MANAGER', $2, $3, $4, 'deviation', $5),
           ($1, 'DIRECTOR', $2, $3, $4, 'deviation', $5)`,
        [
          auth.tenantId,
          body.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
          `${auth.fullName}: ${body.title!.trim()}`,
          body.description!.trim(),
          id,
        ]
      );

      await writeAuditLog(
        {
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          actorName: auth.fullName,
          actorRole: auth.role,
          action: 'DEVIATION_REPORTED',
          entityType: 'deviation',
          entityId: id,
          newValue: { title: body.title, severity: body.severity || 'WARNING' },
          ipAddress: getClientIp(req),
        },
        tx
      );
      return id;
    });

    return NextResponse.json({ ok: true, id: deviationId }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Xabar yuborishda xato' },
      { status: 400 }
    );
  }
}
