import { NextResponse } from 'next/server';
import { withTransaction } from '@/db/client';
import { requireApiAuth, getClientIp } from '@/modules/auth/session';
import { writeAuditLog } from '@/modules/audit/service';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const check = await requireApiAuth(req, 'documents.approve');
  if (!check.ok) return check.response;
  const { auth } = check;
  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as {
    decision?: 'APPROVED' | 'RETURNED';
    reason?: string;
  };
  const decision = body.decision === 'RETURNED' ? 'RETURNED' : 'APPROVED';

  try {
    await withTransaction(async (tx) => {
      const pRes = await tx.query<{ id: string; product_id: string; status: string; version_no: number; notes: string }>(
        `SELECT id, product_id, status, version_no, notes
         FROM haccp_plan_versions WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
        [id, auth.tenantId]
      );
      const plan = pRes.rows[0];
      if (!plan) throw new Error('HACCP reja versiyasi topilmadi');

      if (decision === 'RETURNED') {
        const note = (body.reason || '').trim();
        if (!note) throw new Error('Qaytarish sababini kiriting');
        await tx.query(
          `UPDATE haccp_plan_versions
           SET status = 'DRAFT', notes = $1
           WHERE id = $2 AND tenant_id = $3`,
          [`[Qaytarilgan: ${note}] ${plan.notes || ''}`.trim(), id, auth.tenantId]
        );
        await writeAuditLog(
          {
            tenantId: auth.tenantId,
            actorUserId: auth.userId,
            actorName: auth.fullName,
            actorRole: auth.role,
            action: 'HACCP_PLAN_RETURNED',
            entityType: 'haccp_plan_version',
            entityId: id,
            previousValue: { status: plan.status },
            newValue: { status: 'DRAFT', versionNo: plan.version_no },
            reason: note,
            ipAddress: getClientIp(req),
          },
          tx
        );
        await tx.query(
          `INSERT INTO notifications (tenant_id, target_role, severity, title, body, entity_type, entity_id)
           VALUES ($1, 'HACCP_MANAGER', 'WARNING', 'HACCP reja qaytarildi', $2, 'haccp_plan_version', $3)`,
          [auth.tenantId, `${auth.fullName}: v${plan.version_no} qaytarildi — ${note}`, id]
        );
        return;
      }

      await tx.query(
        `UPDATE haccp_plan_versions SET status = 'ARCHIVED'
         WHERE tenant_id = $1 AND product_id = $2 AND status = 'APPROVED' AND id != $3`,
        [auth.tenantId, plan.product_id, id]
      );

      await tx.query(
        `UPDATE haccp_plan_versions
         SET status = 'APPROVED', approved_by = $1, approved_at = NOW()
         WHERE id = $2 AND tenant_id = $3`,
        [auth.userId, id, auth.tenantId]
      );

      await tx.query(
        `INSERT INTO notifications (tenant_id, target_role, severity, title, body, entity_type, entity_id)
         VALUES ($1, 'HACCP_MANAGER', 'INFO', 'HACCP reja tasdiqlandi', $2, 'haccp_plan_version', $3)`,
        [auth.tenantId, `${auth.fullName} tomonidan v${plan.version_no} rasman tasdiqlandi`, id]
      );

      await writeAuditLog(
        {
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          actorName: auth.fullName,
          actorRole: auth.role,
          action: 'HACCP_PLAN_APPROVED',
          entityType: 'haccp_plan_version',
          entityId: id,
          previousValue: { status: plan.status },
          newValue: { status: 'APPROVED', versionNo: plan.version_no },
          reason: body.reason || '',
          ipAddress: getClientIp(req),
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Rejani tasdiqlashda xatolik' },
      { status: 400 }
    );
  }
}
