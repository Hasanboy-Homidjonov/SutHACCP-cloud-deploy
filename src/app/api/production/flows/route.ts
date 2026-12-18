import { NextResponse } from 'next/server';
import { dbQuery, withTransaction } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'production:read');
  if (!check.ok) return check.response;
  const { auth } = check;

  const flows = await dbQuery(
    `SELECT f.id, f.product_id, p.name AS product_name, f.version_no, f.status,
            f.diagram_json, f.verified_onsite_at, f.approved_at, f.created_at
     FROM process_flow_versions f
     JOIN products p ON p.id = f.product_id
     WHERE f.tenant_id = $1
     ORDER BY f.created_at DESC
     LIMIT 100`,
    [auth.tenantId]
  );

  const stages = await dbQuery(
    `SELECT id, flow_version_id, stage_order, stage_code, name, inputs, outputs, equipment_notes, is_ccp_candidate
     FROM process_stages
     WHERE tenant_id = $1
     ORDER BY stage_order ASC
     LIMIT 500`,
    [auth.tenantId]
  );

  return NextResponse.json({ flows: flows.rows, stages: stages.rows });
}

export async function POST(req: Request) {
  const check = await requireApiAuth(req, 'production:write');
  if (!check.ok) return check.response;
  const { auth } = check;

  try {
    const body = (await req.json()) as {
      productId?: string;
      stages?: Array<{
        code: string;
        name: string;
        inputs?: string;
        outputs?: string;
        equipmentNotes?: string;
        isCcpCandidate?: boolean;
      }>;
    };

    if (!body.productId || !Array.isArray(body.stages) || body.stages.length === 0) {
      return NextResponse.json({ error: 'Mahsulot va kamida bitta texnologik bosqich kerak' }, { status: 400 });
    }

    const flowId = await withTransaction(async (tx) => {
      const prodCheck = await tx.query('SELECT id FROM products WHERE id = $1 AND tenant_id = $2', [
        body.productId,
        auth.tenantId,
      ]);
      if (!prodCheck.rows[0]) throw new Error('Mahsulot topilmadi');

      const vRes = await tx.query<{ next_v: number }>(
        `SELECT COALESCE(MAX(version_no), 0)::int + 1 AS next_v
         FROM process_flow_versions WHERE tenant_id = $1 AND product_id = $2`,
        [auth.tenantId, body.productId]
      );
      const nextV = vRes.rows[0].next_v;

      const fRes = await tx.query<{ id: string }>(
        `INSERT INTO process_flow_versions (tenant_id, product_id, version_no, status, diagram_json, created_by)
         VALUES ($1, $2, $3, 'DRAFT', $4::jsonb, $5) RETURNING id`,
        [auth.tenantId, body.productId, nextV, JSON.stringify(body.stages), auth.userId]
      );
      const fid = fRes.rows[0].id;

      for (let i = 0; i < body.stages!.length; i++) {
        const s = body.stages![i];
        await tx.query(
          `INSERT INTO process_stages (
             tenant_id, flow_version_id, stage_order, stage_code, name, inputs, outputs, equipment_notes, is_ccp_candidate
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            auth.tenantId,
            fid,
            i + 1,
            s.code.trim(),
            s.name.trim(),
            s.inputs || '',
            s.outputs || '',
            s.equipmentNotes || '',
            Boolean(s.isCcpCandidate),
          ]
        );
      }

      await writeAuditLog(
        {
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          actorName: auth.fullName,
          actorRole: auth.role,
          action: 'PROCESS_FLOW_CREATED',
          entityType: 'process_flow_version',
          entityId: fid,
          newValue: { versionNo: nextV, stageCount: body.stages!.length },
          ipAddress: getClientIp(req),
        },
        tx
      );
      return fid;
    });

    return NextResponse.json({ ok: true, id: flowId }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Jarayon sxemasini saqlashda xatolik' },
      { status: 400 }
    );
  }
}
