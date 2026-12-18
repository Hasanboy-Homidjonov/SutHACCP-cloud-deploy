import { NextResponse } from 'next/server';
import { withTransaction } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const check = await requireApiAuth(req, 'haccp:approve');
  if (!check.ok) return check.response;
  const { auth } = check;
  const { id } = await context.params;

  try {
    await withTransaction(async (tx) => {
      const fRes = await tx.query<{ id: string; product_id: string; status: string }>(
        `SELECT id, product_id, status FROM process_flow_versions WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
        [id, auth.tenantId]
      );
      const flow = fRes.rows[0];
      if (!flow) throw new Error('Oqim diagrammasi topilmadi');

      await tx.query(
        `UPDATE process_flow_versions SET status = 'ARCHIVED'
         WHERE tenant_id = $1 AND product_id = $2 AND status = 'APPROVED' AND id != $3`,
        [auth.tenantId, flow.product_id, id]
      );

      await tx.query(
        `UPDATE process_flow_versions
         SET status = 'APPROVED', verified_onsite_at = COALESCE(verified_onsite_at, NOW()),
             verified_by = COALESCE(verified_by, $1), approved_by = $1, approved_at = NOW()
         WHERE id = $2 AND tenant_id = $3`,
        [auth.userId, id, auth.tenantId]
      );

      await writeAuditLog(
        {
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          actorName: auth.fullName,
          actorRole: auth.role,
          action: 'PROCESS_FLOW_APPROVED',
          entityType: 'process_flow_version',
          entityId: id,
          previousValue: { status: flow.status },
          newValue: { status: 'APPROVED' },
          ipAddress: getClientIp(req),
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Tasdiqlashda xatolik' },
      { status: 400 }
    );
  }
}
